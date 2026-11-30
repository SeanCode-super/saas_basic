#!/usr/bin/env python3
"""Manage the local macOS real-estate preview and its existing MySQL copy."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[2]
RUNTIME = ROOT / "data/backend-runtime/real-estate-preview"
STORAGE = RUNTIME / "data/storage"
RELEASES = ROOT / "data/backend-runtime/real-estate-releases"
CONFIG = RUNTIME / "preview.json"
OWNERS = RUNTIME / "processes.json"
REDIS_AUTH = RUNTIME / "redis-auth.conf"
PORTS = {"redis": 16381, "backend": 18082, "pc": 9528, "h5": 5174}
ORDER = tuple(PORTS)
API = "http://127.0.0.1:18082"
VITE = ROOT / "web/node_modules/vite/bin/vite.js"
H5_CONFIG = Path(__file__).resolve().with_name("h5.config.mjs")
LEGACY = Path("/private/tmp/tianshu-estate-preview-runtime")
BUSINESS_KEYS = {"DB_NAME","DB_USERNAME","DB_PASSWORD","SAAS_VAULT_MASTER_KEY","JWT_SECRET","SAAS_TOKEN_SECRET"}
class LocalRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, h, url):
        raise PreviewError("预览探针收到了重定向")


HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), LocalRedirect())


class PreviewError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise PreviewError(message)


def command(args, *, timeout=10, **kw):
    result = subprocess.run(list(map(str, args)), capture_output=True, text=True, timeout=timeout, **kw)
    if result.returncode:
        # Subprocess stderr can contain database login or connection details.
        raise PreviewError(f"{Path(args[0]).name} 执行失败（{result.returncode}）")
    return result.stdout.strip()


def private_text(path):
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and not st.st_mode & 0o077,
            f"需要当前用户拥有的 0600 文件 {path}")
    return path.read_text()


def save(path, content):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
    os.replace(temp, path)


def read_json(path):
    return json.loads(private_text(path))


def store_json(path, value):
    save(path, json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def shell_env():
    environment = {key: os.environ[key] for key in ("PATH","HOME","TMPDIR","USER","LOGNAME","LANG")
                   if key in os.environ}
    environment["LC_ALL"] = "C"
    return environment


def business():
    values = {}
    for row in private_text(ROOT / ".env").splitlines():
        key, sep, value = row.partition("=")
        if sep and key.strip() in BUSINESS_KEYS:
            value = value.strip()
            if len(value) >= 2 and value[0] in "'\"" and value[-1] == value[0]:
                value = value[1:-1]
            values[key.strip()] = value
    require(all(values.get(k) for k in ("DB_NAME","DB_USERNAME","DB_PASSWORD")),
            "仓库受保护的 .env 缺少业务数据库配置")
    require(values["DB_USERNAME"].lower() not in ("root","mysql","admin","administrator"),
            "预览需要业务数据库账号")
    return values


def docker(config, *args, **opts):
    return command(["docker","--host","unix://" + config["socket"],*args], **opts)


def container(config):
    # Inspect named fields only. Config.Env can contain the initial DBA password.
    fmt = "{{json .Id}} {{json .Image}} {{json .Name}} {{json .State.Running}}"
    row = docker(config,"inspect","--format",fmt,config["name"]).split()
    cid, img, name, running = [json.loads(s) for s in row]
    mounts = json.loads(docker(config,"inspect","--format","{{json .Mounts}}",cid))
    volumes = [m for m in mounts if m["Destination"] == "/var/lib/mysql"]
    require(len(volumes)==1 and volumes[0]["Type"]=="volume" and volumes[0]["Name"]==config["volume"],
            "指定副本的 MySQL 数据卷与配置不符")
    require(name=="/"+config["name"] and (not config.get("id") or cid==config["id"])
            and (not config.get("image") or img==config["image"]), "预览容器标识或镜像已经改变")
    published=json.loads(docker(config,"inspect","--format","{{json .HostConfig.PortBindings}}",cid)) or {}
    db_bind=published.get("3306/tcp") or []
    require(len(db_bind)==1 and db_bind[0].get("HostIp")=="127.0.0.1"
            and all(k=="3306/tcp" or not v for k,v in published.items()),
            "容器启动配置必须只把数据库映射到本机回环接口")
    requested=db_bind[0].get("HostPort")
    if requested and requested!="0":
        require(int(requested)>=1024 and int(requested) not in {3306,8080,9527,*PORTS.values()},
                "容器启动配置占用了主服务或预览端口")
    result = {"id":cid,"image":img,"running":running}
    if running:
        ports = json.loads(docker(config,"inspect","--format","{{json .NetworkSettings.Ports}}",cid))
        bindings = ports.get("3306/tcp") or []
        require(len(bindings)==1 and bindings[0]["HostIp"]=="127.0.0.1", "副本必须只发布一个本机回环 MySQL 端口")
        port = int(bindings[0]["HostPort"])
        require(1024<=port<=65535 and port not in {3306,8080,9527,*PORTS.values()}, "副本端口与主服务或预览端口重叠")
        result["port"] = port
    return result


def validate_db(config, port, target):
    creds = business()
    require(creds["DB_NAME"]==config["schema"], "业务配置与固定副本库名不符")
    query = """SET TRANSACTION READ ONLY; START TRANSACTION;
SELECT @@server_uuid,VERSION(),MAX(CAST(version AS UNSIGNED)),SUM(success=0) FROM flyway_schema_history;
SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND trigger_name IN
('re_visit_dept_on_create','re_visit_cancellation_time','re_order_cancellation_time','re_audit_block_update','re_audit_block_delete');
SELECT DISTINCT COALESCE(base_path,'') FROM file_storage WHERE UPPER(storage_type)='LOCAL' AND deleted=0;
COMMIT; SHOW GRANTS;"""
    env = {**shell_env(), "MYSQL_PWD":creds["DB_PASSWORD"]}
    output = command(["mysql","--no-defaults","--protocol=TCP","--host=127.0.0.1",f"--port={port}",
                      "--connect-timeout=3","--batch","--raw","--skip-column-names","--default-character-set=utf8mb4",
                      "--user="+creds["DB_USERNAME"],"--database="+creds["DB_NAME"]], input=query,env=env)
    lines = output.splitlines()
    uuid, version, history, failed = lines[0].split("\t")
    require(not config.get("uuid") or config["uuid"]==uuid, "副本 UUID 与配置不符")
    require(history.isdigit() and 123<=int(history)<=target and failed=="0" and lines[1]=="5",
            f"副本迁移状态或五个房产触发器不符（当前 V{history}，发布包 V{target}）")
    require(STORAGE.is_dir() and STORAGE.resolve()==STORAGE and RUNTIME.resolve()==RUNTIME,
            f"独立文件目录需要就位 {STORAGE}")
    grants=[s.replace("\\_","_") for s in lines[2:] if s.startswith("GRANT ")]
    schema_grant=f" ON `{creds['DB_NAME']}`.* TO "
    require(grants and all(" WITH GRANT OPTION" not in s and (
            s.startswith("GRANT USAGE ON *.* TO ") or schema_grant in s) for s in grants),
            "预览需要仅有业务库权限的数据库登录")
    for base in [s for s in lines[2:] if not s.startswith("GRANT ")]:
        target = (RUNTIME / base).resolve() if base.strip() else STORAGE
        require(target==STORAGE or STORAGE in target.parents, "副本 LOCAL 文件存储越出了预览目录")
    return uuid,version,int(history)


def release_revision(path):
    match=re.fullmatch(r"saas-real-estate-v([1-9][0-9]*)-([0-9a-f]{12})\.jar",path.name)
    require(match and int(match[1])>=123,"JAR 文件名需要包含迁移版本和发布摘要")
    return int(match[1])


def jar_identity(path):
    path = path.absolute()
    require(path.parent==RELEASES and path.is_file() and path.resolve()==path, "请指定发布目录中的已验证 JAR")
    revision=release_revision(path)
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream,"sha256").hexdigest()
    require(path.stem.endswith("-"+digest[:12]), "JAR 内容与发布摘要不符")
    with zipfile.ZipFile(path) as archive:
        versions=[int(m[1]) for name in archive.namelist()
                  if (m:=re.fullmatch(r"BOOT-INF/classes/db/migration/V(\d+)__[^/$]+\.(?:sql|class)",name))]
        require("Start-Class: com.saasbasics.platform.SaasBasicsApplication" in archive.read("META-INF/MANIFEST.MF").decode()
                and "BOOT-INF/classes/db/migration/V123__real_estate_append_only_audit.sql" in archive.namelist()
                and max(versions,default=0)==revision, "发布包的启动类、基础审计迁移或最高迁移版本与文件名不符")
    return digest


def redis_secret():
    match = re.fullmatch(r"requirepass ([A-Fa-f0-9]{64})\s*",private_text(REDIS_AUTH))
    require(match, "独立 Redis 凭据格式错误")
    return match[1]


def redis_ping(secret):
    value = command(["redis-cli","-h","127.0.0.1","-p",str(PORTS["redis"]),"PING"],
                    env={**shell_env(),"REDISCLI_AUTH":secret},timeout=4)
    require(value=="PONG","独立 Redis 未使用已登记的密码")


def listener(port):
    p = subprocess.run(["/usr/sbin/lsof","-nP",f"-iTCP:{port}","-sTCP:LISTEN","-Fpn"],
                       capture_output=True,text=True)
    if p.returncode==1 and not p.stdout and not p.stderr:
        return None
    require(p.returncode==0,"无法核对本机监听进程")
    pids = {int(row[1:]) for row in p.stdout.splitlines() if row.startswith("p")}
    addresses = {row[1:] for row in p.stdout.splitlines() if row.startswith("n")}
    require(len(pids)==1 and addresses=={f"127.0.0.1:{port}"}, f"端口 {port} 由其他地址或多个进程占用")
    return pids.pop()


def fingerprint(pid):
    start = command(["/bin/ps","-p",pid,"-o","lstart="],env=shell_env())
    uid = command(["/bin/ps","-p",pid,"-o","uid="],env=shell_env())
    desc = command(["/bin/ps","-p",pid,"-o","command="],env=shell_env())
    require(int(uid)==os.getuid(),"监听进程属于其他系统用户")
    raw = command(["/usr/sbin/lsof","-a","-p",pid,"-d","cwd,1","-Fn"])
    descriptors = {}
    kind = ""
    for line in raw.splitlines():
        if line.startswith("f"):
            kind=line[1:]
        elif line.startswith("n"):
            descriptors[kind]=line[1:]
    return {"pid":pid,"created":start,"command":hashlib.sha256(desc.encode()).hexdigest(),
            "cwd":descriptors.get("cwd"),"log":descriptors.get("1")},desc


def adopted(name, identity, desc, jar):
    log = Path(identity["log"] or "")
    cwd = Path(identity["cwd"] or "")
    if log not in (RUNTIME / (name+".log"),Path("/private/tmp/tianshu-estate-preview-"+name+".log")):
        return False
    if name=="redis":
        return cwd in (RUNTIME,LEGACY) and "redis-server 127.0.0.1:16381" in desc
    if name=="backend":
        return cwd in (RUNTIME,LEGACY) and "-Dserver.address=127.0.0.1" in desc and "-Dserver.port=18082" in desc and desc.endswith("-jar "+str(jar))
    if name=="pc":
        return (cwd==ROOT/"web" and any(str(p)+" " in desc for p in (VITE,ROOT/"web/node_modules/.bin/vite"))
                and "--host 127.0.0.1" in desc and "--port 9528" in desc and "--strictPort" in desc)
    current = cwd==ROOT and str(H5_CONFIG) in desc and str(VITE) in desc and "--port 5174" in desc and "--strictPort" in desc
    legacy = (cwd==ROOT and '--input-type=module' in desc and 'root:resolve("mobile")' in desc
              and 'vite/dist/node/index.js' in desc and 'port:5174' in desc and API in desc)
    return current or legacy


def http_ready(name):
    port=PORTS[name]
    with HTTP.open(f"http://127.0.0.1:{port}/api/health/ready",timeout=3) as response:
        data=json.load(response)
    require(data.get("success") and (data.get("data") or {}).get("status")=="UP",f"{name} API 就绪探针失败")
    if name in ("pc","h5"):
        with HTTP.open(f"http://127.0.0.1:{port}/",timeout=3) as response:
            require("html" in response.headers.get("Content-Type","") and bool(response.read(256)),f"{name} 页面未就绪")


def health(name):
    if name=="redis":
        redis_ping(redis_secret())
    else:
        http_ready(name)


def owners():
    return read_json(OWNERS) if OWNERS.exists() else {}


def configure(args):
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*",args.container) and
            re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*",args.volume),"容器名与数据卷名需明确指定")
    local_socket = Path(args.docker_socket).expanduser().absolute()
    require(stat.S_ISSOCK(local_socket.stat().st_mode),"Docker 连接必须是本机 Unix socket")
    config={"name":args.container,"volume":args.volume,"socket":str(local_socket),"schema":business()["DB_NAME"]}
    old = read_json(CONFIG) if CONFIG.exists() else {}
    if old:
        require(all(config[k]==old[k] for k in config),"现有预览已经绑定到另一个副本")
        config.update({k:old[k] for k in ("id","image","uuid")})
    database=container(config)
    require(database["running"],"首次登记时需要运行中的指定副本")
    config.update({k:database[k] for k in ("id","image")})
    jar=Path(args.jar).absolute()
    config.update(jar=str(jar),sha256=jar_identity(jar))
    config["uuid"],_,_=validate_db(config,database["port"],release_revision(jar))
    if REDIS_AUTH.exists():
        secret=redis_secret()
    elif args.redis_secret_file:
        secret=private_text(Path(args.redis_secret_file)).strip()
    else:
        require(listener(PORTS["redis"]) is None,"现有 Redis 需要通过 --redis-secret-file 登记原有私密配置")
        secret=secrets.token_hex(32)
    require(re.fullmatch("[A-Fa-f0-9]{64}",secret),"请使用预览已有的 64 位十六进制 Redis 凭据")
    records=owners()
    if args.adopt_current:
        for name,port in PORTS.items():
            pid=listener(port)
            if not pid:
                continue
            ident,desc=fingerprint(pid)
            require(ident==records.get(name) or adopted(name,ident,desc,jar), f"{name} 的进程身份不匹配，未登记")
            if name=="redis": redis_ping(secret)
            else: http_ready(name)
            records[name]=ident
            if name=="backend":
                profile=Path(ident["cwd"])/"preview.sb"
                policy=private_text(profile)
                allowed=re.findall(r'\(remote tcp "localhost:(\d+)"\)',policy)
                require(sorted(allowed)==sorted((str(database["port"]),str(PORTS["redis"])))
                        and "(deny network-outbound)" in policy,
                        "现有后端的出站隔离与指定副本不符")
                records["backend_db_port"]=database["port"]
    if not REDIS_AUTH.exists():
        save(REDIS_AUTH,"requirepass "+secret+"\n")
    store_json(CONFIG,config)
    store_json(OWNERS,records)
    print(f"已登记数据库 {config['name']} / {config['volume']}，发布包 {jar.name}")


def prepare_database(config, start=False):
    db=container(config)
    if start and not db["running"]:
        docker(config,"start",db["id"],timeout=45)
        db=container(config)
    require(db["running"],"已登记的数据库副本已停止")
    until = time.monotonic()+(65 if start else 0)
    while True:
        try:
            _,version,history=validate_db(config,db["port"],release_revision(Path(config["jar"])))
            return db["port"],version,history
        except PreviewError as exc:
            if time.monotonic()>=until or not str(exc).startswith("mysql 执行失败"):
                raise
            time.sleep(1)


def launch_spec(name,config,db_port):
    env=shell_env()
    if name=="backend":
        env.update(business(),DB_HOST="127.0.0.1",DB_PORT=str(db_port),REDIS_HOST="127.0.0.1",
                   REDIS_PORT=str(PORTS["redis"]),REDIS_PASSWORD=redis_secret())
        policy=RUNTIME/"preview.sb"
        save(policy,'(version 1)\n(allow default)\n(deny network-outbound)\n'
             f'(allow network-outbound (remote tcp "localhost:{db_port}") (remote tcp "localhost:16381"))\n')
        args=["/usr/bin/sandbox-exec","-f",policy,ROOT/"bin/with-jdk","java","-Djava.net.preferIPv4Stack=true",
              "-Dserver.address=127.0.0.1","-Dserver.port=18082",
              "-Dspring.flyway.enabled="+str(bool(config.get("pending_revision"))).lower(),
              "-Dspring.flyway.clean-disabled=true","-Dspring.flyway.baseline-on-migrate=false",
              f"-Dspring.flyway.target={release_revision(Path(config['jar']))}",
              f"-Dsaas.file.local-path={STORAGE}","-Dsaas-basics.security.cors-allowed-origins[0]=http://127.0.0.1:9528",
              "-Dsaas-basics.security.cors-allowed-origins[1]=http://127.0.0.1:5174","-jar",config["jar"]]
        return args,RUNTIME,env
    if name=="redis":
        path=RUNTIME/"redis.conf"
        save(path,f'bind 127.0.0.1\nport 16381\nprotected-mode yes\nsave ""\nappendonly no\ninclude "{REDIS_AUTH}"\n')
        return ["redis-server",path],RUNTIME,env
    require(VITE.is_file(),f"请先安装 {ROOT/'web'} 的项目依赖")
    env["VITE_API_PROXY_TARGET"]=API
    if name=="pc":
        return ["node",VITE,"--host","127.0.0.1","--port","9528","--strictPort"],ROOT/"web",env
    require((ROOT/"mobile/dist/build/h5/index.html").is_file(),"缺少 H5 构建产物，请在 mobile 下执行 npm run build:h5")
    return ["node",VITE,"preview",ROOT/"mobile","--config",H5_CONFIG,"--outDir","dist/build/h5",
            "--host","127.0.0.1","--port","5174","--strictPort"],ROOT,env


def start_service(name,config,db_port,records):
    pid=listener(PORTS[name])
    if pid:
        identity,desc=fingerprint(pid)
        require(identity==records.get(name),f"{name} 端口正由未登记的进程占用")
        if name=="backend":
            require(records.get("backend_db_port")==db_port and desc.endswith("-jar "+config["jar"]),
                    "后端仍在使用原映射或发布包，请执行 restart backend")
        health(name)
        return
    args,cwd,env=launch_spec(name,config,db_port)
    log_path=RUNTIME/(name+".log")
    fd=os.open(log_path,os.O_WRONLY|os.O_APPEND|os.O_CREAT|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"ab") as log:
        proc=subprocess.Popen(list(map(str,args)),cwd=cwd,env=env,stdin=subprocess.DEVNULL,
                              stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
    try:
        until=time.monotonic()+(150 if name=="backend" else 30)
        while time.monotonic()<until and proc.poll() is None:
            seen=listener(PORTS[name])
            if seen:
                require(seen==proc.pid,f"{name} 启动期间端口被其他进程占用")
                try:
                    health(name)
                except (PreviewError,OSError,ValueError):
                    time.sleep(.4)
                    continue
                ident,desc=fingerprint(seen)
                require(adopted(name,ident,desc,config["jar"]),f"{name} 新进程标识核对失败")
                records[name]=ident
                if name=="backend":
                    records["backend_db_port"]=db_port
                store_json(OWNERS,records)
                print(f"{name} 已就绪 127.0.0.1:{PORTS[name]}")
                return
            time.sleep(.4)
        raise PreviewError(f"{name} 未就绪，日志在 {RUNTIME/(name+'.log')}")
    except BaseException:
        if proc.poll() is None:
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired: pass
        raise


def stop_owned(name,records):
    pid=listener(PORTS[name])
    if pid is None: return
    require(fingerprint(pid)[0]==records.get(name),f"{name} 的 PID、启动时间或指纹已变化，拒绝停止")
    os.kill(pid,signal.SIGTERM)
    until=time.monotonic()+30
    while time.monotonic()<until:
        if listener(PORTS[name]) is None:
            state=subprocess.run(["/bin/ps","-p",str(pid),"-o","stat=,lstart="],
                                 capture_output=True,text=True,env=shell_env())
            if state.returncode or state.stdout.lstrip().startswith("Z") or records[name]["created"] not in state.stdout:
                return
        time.sleep(.35)
    raise PreviewError(f"{name} 未正常释放监听端口")


def manage(args):
    config=read_json(CONFIG)
    jar=Path(config["jar"])
    records=owners()
    if args.action=="status":
        ok=True
        port=None
        try:
            require(jar_identity(jar)==config["sha256"],"已登记 JAR 的内容已改变")
            print(f"发布包 {jar.name}")
            port,version,history=prepare_database(config)
            print(f"MySQL {version}  127.0.0.1:{port}  {config['volume']}  V{history}")
            require(history==release_revision(jar),"已登记的发布包有待升级副本")
        except (PreviewError,OSError,ValueError) as exc:
            print(f"副本环境检查失败  {exc}")
            ok=False
        for name,service_port in PORTS.items():
            try:
                pid=listener(service_port)
                require(pid is not None,"未运行")
                identity,desc=fingerprint(pid)
                require(identity==records.get(name),"监听进程未经登记")
                health(name)
                if name=="backend" and port is not None:
                    require(records.get("backend_db_port")==port and desc.endswith("-jar "+str(jar)),
                            "已登记的新发布包或数据库映射有待重启生效")
                print(f"{name:7} 127.0.0.1:{service_port}  正常（PID {pid}）")
            except (PreviewError,OSError,ValueError) as exc:
                print(f"{name:7} 127.0.0.1:{service_port}  {exc}")
                ok=False
        return 0 if ok else 1
    require(jar_identity(jar)==config["sha256"],"已登记 JAR 的内容已改变")
    port,version,history=prepare_database(config,start=True)
    config["pending_revision"]=history<release_revision(jar)
    print(f"MySQL {version}  127.0.0.1:{port}  {config['volume']}  V{history}")
    selected=list(ORDER) if args.service=="all" else [args.service]
    dependencies={"redis":["redis"],"backend":["redis","backend"],
                  "pc":["redis","backend","pc"],"h5":["redis","backend","h5"],"all":list(ORDER)}
    needed=dependencies[args.service]
    preflight(needed)
    if args.action=="restart":
        # Validate all owners before sending the first signal.
        for name in selected:
            pid=listener(PORTS[name])
            require(not pid or fingerprint(pid)[0]==records.get(name),f"{name} 端口由未登记的进程占用")
        for name in needed:
            if name not in selected:
                start_service(name,config,port,records)
        for name in reversed(selected): stop_owned(name,records)
    for name in needed:
        start_service(name,config,port,records)
    if "backend" in needed and config["pending_revision"]:
        _,_,applied=validate_db(config,port,release_revision(jar))
        require(applied==release_revision(jar),"服务已启动，副本迁移版本与发布包不一致")
        print(f"已核验独立副本 V{applied} 和五个触发器")
    return 0


def preflight(services):
    binaries={"redis":"redis-server","backend":"java","pc":"node","h5":"node"}
    for name in services:
        require(shutil.which(binaries[name]),f"{name} 缺少本机程序 {binaries[name]}")
    if "backend" in services:
        require(Path("/usr/bin/sandbox-exec").is_file(),"后端需要 macOS sandbox-exec 网络隔离")
        command([ROOT/"bin/with-jdk","java","-version"])
        redis_secret()
    if "pc" in services or "h5" in services:
        require(VITE.is_file(),"请先安装 web 的项目依赖")
    if "h5" in services:
        require((ROOT/"mobile/dist/build/h5/index.html").is_file(),"H5 构建产物缺失")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    commands=parser.add_subparsers(dest="action",required=True)
    setup=commands.add_parser("configure")
    setup.add_argument("--container",required=True)
    setup.add_argument("--volume",required=True)
    setup.add_argument("--jar",required=True)
    setup.add_argument("--docker-socket",default=str(Path.home()/".colima/default/docker.sock"))
    setup.add_argument("--redis-secret-file")
    setup.add_argument("--adopt-current",action="store_true")
    release=commands.add_parser("use-jar")
    release.add_argument("jar")
    commands.add_parser("status")
    for action in ("start","restart"):
        sub=commands.add_parser(action)
        sub.add_argument("service",nargs="?",default="all",choices=["all",*ORDER])
    args=parser.parse_args()
    os.umask(0o077)
    require(sys.platform=="darwin","此工具使用 macOS 的进程与出站网络隔离")
    require(RUNTIME.is_dir() and RUNTIME.resolve()==RUNTIME and RUNTIME.stat().st_uid==os.getuid()
            and not RUNTIME.stat().st_mode & 0o077,
            f"需要当前预览专用的 0700 运行目录 {RUNTIME}")
    if args.action=="status":
        return manage(args)
    with (RUNTIME/"lifecycle.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if args.action=="configure":
            configure(args)
            return 0
        if args.action=="use-jar":
            config=read_json(CONFIG)
            jar=Path(args.jar).absolute()
            config.update(jar=str(jar),sha256=jar_identity(jar))
            prepare_database(config)
            store_json(CONFIG,config)
            print(f"已登记 {jar.name}，运行进程继续服务")
            return 0
        return manage(args)


if __name__=="__main__":
    try:
        sys.exit(main())
    except (PreviewError,OSError,ValueError,zipfile.BadZipFile,subprocess.TimeoutExpired) as exc:
        print(f"预览检查失败：{exc}",file=sys.stderr)
        sys.exit(1)
