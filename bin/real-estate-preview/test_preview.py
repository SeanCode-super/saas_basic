import json
import unittest
from pathlib import Path
from unittest.mock import patch

import preview


class OwnershipTest(unittest.TestCase):
    def test_an_unrelated_listener_never_receives_a_signal(self):
        recorded = {"pid": 341, "created": "earlier"}
        changed = {"pid": 341, "created": "now"}
        with patch.object(preview, "listener", return_value=341), \
             patch.object(preview, "fingerprint", return_value=(changed, "node")), \
             patch.object(preview.os, "kill") as kill:
            with self.assertRaises(preview.PreviewError):
                preview.stop_owned("pc", {"pc": recorded})
            kill.assert_not_called()

    def test_adoption_requires_the_preview_log_and_expected_entry(self):
        ident = {"cwd": str(preview.ROOT / "web"), "log": str(preview.RUNTIME / "pc.log")}
        desc = f"node {preview.VITE} --host 127.0.0.1 --port 9528 --strictPort"
        self.assertTrue(preview.adopted("pc", ident, desc, Path("unused")))
        self.assertFalse(preview.adopted("pc", {**ident, "log": "/tmp/another-app.log"}, desc, Path("unused")))
        self.assertFalse(preview.adopted("pc", ident, desc.replace("9528", "9527"), Path("unused")))


class DatabaseIdentityTest(unittest.TestCase):
    def inspect(self, config, *, volume="estate-volume", host="127.0.0.1", cid="known", running=True):
        args = [
            f'"{cid}" "sha256:image" "/estate" {str(running).lower()}',
            json.dumps([{"Type":"volume","Destination":"/var/lib/mysql","Name":volume}]),
            json.dumps({"3306/tcp":[{"HostIp":host,"HostPort":"32768"}]}),
            json.dumps({"3306/tcp":[{"HostIp":host,"HostPort":"32768"}]}),
        ]
        with patch.object(preview, "docker", side_effect=args):
            return preview.container(config)

    def test_only_pinned_container_volume_and_loopback_are_accepted(self):
        cfg={"name":"estate","volume":"estate-volume","id":"known","image":"sha256:image"}
        self.assertEqual(self.inspect(cfg)["port"],32768)
        for args in ({"volume":"other"},{"cid":"replacement"},{"host":"0.0.0.0"},{"host":"0.0.0.0","running":False}):
            with self.subTest(args=args), self.assertRaises(preview.PreviewError):
                self.inspect(cfg,**args)

    def test_source_port_cannot_be_used_as_preview(self):
        cfg={"name":"estate","volume":"estate-volume"}
        responses=[
            '"known" "sha256:image" "/estate" true',
            '[{"Type":"volume","Destination":"/var/lib/mysql","Name":"estate-volume"}]',
            '{"3306/tcp":[{"HostIp":"127.0.0.1","HostPort":"3306"}]}',
            '{"3306/tcp":[{"HostIp":"127.0.0.1","HostPort":"3306"}]}',
        ]
        with patch.object(preview, "docker", side_effect=responses), self.assertRaises(preview.PreviewError):
            preview.container(cfg)


if __name__ == "__main__":
    unittest.main()
