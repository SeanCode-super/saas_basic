"""Run one repository Testcontainers MySQL suite on a new private MySQL server.

From the repository root with JDK 27, Maven, mysql and mysqld on PATH:
  bin/with-jdk python3 bin/real-estate-pilot/native_mysql.py RealEstateStudioMySqlTest
  bin/with-jdk python3 bin/real-estate-pilot/native_mysql.py TenantIsolationTest
  bin/with-jdk python3 bin/real-estate-pilot/native_mysql.py WorkspaceMySqlTest
  bin/with-jdk python3 bin/real-estate-pilot/native_mysql.py RealEstateModuleIntegrationTest

No Docker or existing database is used. Only the connection fixture in a temporary
copy is adapted. The reported result covers native MySQL, not the Docker image.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import hashlib
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ROOT = Path.cwd()
parser = argparse.ArgumentParser()
parser.add_argument("suite", choices=["RealEstateUsageMySqlTest", "RealEstateIntakeMySqlTest", "RealEstateAdvisorMemoMySqlTest",
                                    "RealEstateTeamProgressMySqlTest", "RealEstateModuleIntegrationTest", "WorkspaceMySqlTest",
                                    "TenantIsolationTest", "RealEstateStudioMySqlTest", "RealEstateInsightsMySqlTest",
                                    "PaySettlementMySqlTest", "RealEstateTradeAdjustmentsMySqlTest"])
args = parser.parse_args()
if not (ROOT / "server/pom.xml").is_file():
    parser.error("Run from the repository root")
APP = Path("server/saas-basics-app")
tests = list((APP / "src/test/java").rglob(args.suite + ".java"))
if len(tests) != 1:
    parser.error("Expected exactly one matching app test file")
path = tests[0]
original = path.read_text()
changed, count = re.subn(
    r"@Testcontainers\(disabledWithoutDocker\s*=\s*true\)",
    "@org.springframework.test.annotation.DirtiesContext", original, count=1)
if count != 1:
    parser.error("No supported Testcontainers class annotation")
changed, count = re.subn(
    r'@Container\s+(?:private\s+)?static\s+final\s+MySQLContainer<\?>\s+MYSQL\s*=\s*new\s+MySQLContainer<>\("mysql:[0-9.]+"\)\s*'
    r'\.withDatabaseName\("saas_basics"\)\s*\.withUsername\("root"\)\s*\.withPassword\("root"\);',
    "", changed, count=1)
if count != 1:
    parser.error("No supported standard MySQL declaration")
for method, envkey in (("getJdbcUrl", "URL"), ("getUsername", "USER"), ("getPassword", "PASSWORD")):
    source = f"MYSQL::{method}"
    if changed.count(source) != 1:
        parser.error("Expected exactly one reference to " + source)
    changed = changed.replace(source, f'() -> System.getenv("PILOT_DB_{envkey}")')
if re.findall(r'\bMYSQL\b', changed):
    parser.error("This suite contains other references to the container")
print(f"{path} native fixture adaptation only. Original sha256={hashlib.sha256(original.encode()).hexdigest()}", flush=True)
subprocess.run(["mysqld","--no-defaults","--version"],check=True)
with TemporaryDirectory(prefix="estate-qa-", dir="/tmp") as workdir:
    work = Path(workdir)
    repo = work / "repo"
    shutil.copytree("server", repo / "server",ignore=shutil.ignore_patterns("target", ".git", "logs", "node_modules", ".env*"))
    if (repo / path).read_text() != original:
        sys.exit("Source changed while taking a snapshot")
    if re.split(r"@Test\b", changed)[1:] != re.split(r"@Test\b", original)[1:]:
        sys.exit("Test body changed unexpectedly")
    (repo / path).write_text(changed)
    with socket.socket() as selector:
        selector.bind(("127.0.0.1", 0))
        port = selector.getsockname()[1]
    secret = secrets.token_hex(20)
    setup = work / "init.sql"
    setup.write_text(
        "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + secrets.token_hex(28) + "';\n"
        "CREATE DATABASE saas_basics;\n"
        "CREATE USER 'pilot_test'@'127.0.0.1' IDENTIFIED BY '" + secret + "';\n"
        "GRANT ALL PRIVILEGES ON saas_basics.* TO 'pilot_test'@'127.0.0.1';\n")
    setup.chmod(0o600)
    mysql = ["mysqld", "--no-defaults", "--datadir="+str(work/"data"), "--log-error="+str(work/"mysql.log")]
    subprocess.run([*mysql,"--initialize-insecure"],check=True)
    proc = subprocess.Popen([*mysql,"--bind-address=127.0.0.1","--port="+str(port),
                             "--skip-name-resolve","--skip-log-bin","--mysqlx=OFF","--event-scheduler=OFF",
                             "--socket="+str(work/"db.sock"),"--pid-file="+str(work/"db.pid"),"--init-file="+str(setup)])
    try:
        for _ in range(240):
            if proc.poll() is not None:
                sys.exit("Private server failed to start")
            if (work/"db.sock").exists():
                check = subprocess.run(["mysql","--no-defaults","--no-login-paths","--protocol=TCP","-h127.0.0.1",
                                        "-P"+str(port),"-upilot_test","-N","saas_basics","-e","SELECT @@datadir"],
                                       env=dict(os.environ,MYSQL_PWD=secret),capture_output=True,text=True)
                if check.returncode==0 and Path(check.stdout.strip()).resolve()==(work/"data").resolve():
                    break
            time.sleep(0.1)
        else:
            sys.exit("Failed to verify private server datadir")
        setup.unlink()
        env = {k:v for k,v in os.environ.items() if not k.startswith(("DB_", "SPRING_", "SAAS_", "REDIS_", "MYSQL_", "MAVEN_ARGS", "JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS", "JDK_JAVA_OPTIONS"))}
        env.update(PILOT_DB_URL=f"jdbc:mysql://127.0.0.1:{port}/saas_basics?useSSL=false&allowPublicKeyRetrieval=true",
                   PILOT_DB_USER="pilot_test", PILOT_DB_PASSWORD=secret, REDIS_HOST="127.0.0.1", REDIS_PORT="1")
        cmd = [str(ROOT/"bin/with-jdk"),"mvn","-B","-ntp","-o","-pl","saas-basics-app","-am","-Dtest="+args.suite,"-Dsurefire.failIfNoSpecifiedTests=false","test"]
        print("Running in a private copy:",*cmd,flush=True)
        with subprocess.Popen(cmd,cwd=repo/"server",env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True) as run:
            for line in run.stdout:
                print(line.replace(secret,"[redacted]"),end="",flush=True)
            if run.wait():
                sys.exit(run.returncode)
        reports = list((repo/APP/"target/surefire-reports").glob("TEST-*."+args.suite+".xml"))
        if len(reports)!=1:
            sys.exit("No unique test report")
        suite = ET.parse(reports[0]).getroot()
        if int(suite.get("tests","0"))==0 or any(int(suite.get(k,"0")) for k in ("failures","errors","skipped")):
            sys.exit("Empty, skipped or unsuccessful suite")
        for case in suite.findall("testcase"):
            print("Verified:",case.get("name"))
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(25)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
