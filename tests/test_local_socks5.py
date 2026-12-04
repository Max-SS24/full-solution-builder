import importlib.util
from pathlib import Path
import subprocess
import sys
import time
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("va_local_checker", Path(__file__).parents[1] / "public/local-socks5-check.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class LocalChecks(unittest.TestCase):
    def test_real_owned_process_exits_after_five_second_countdown(self):
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        start = time.monotonic()
        try:
            checker.cleanup(child, True)
            elapsed = time.monotonic() - start
            self.assertGreaterEqual(elapsed, 5)
            self.assertLess(elapsed, 9)
            self.assertIsNotNone(child.poll())
        finally:
            if child.poll() is None:
                child.kill()
                child.wait()

    def test_success_waits_five_seconds_then_closes_owned_child(self):
        child, wait = Mock(), Mock()
        child.poll.return_value = None
        checker.cleanup(child, True, wait)
        wait.assert_called_once_with(5)
        child.terminate.assert_called_once()
        child.wait.assert_called_once_with(timeout=3)

    def test_failure_has_no_shutdown_delay(self):
        child, wait = Mock(), Mock()
        child.poll.return_value = None
        checker.cleanup(child, False, wait)
        wait.assert_not_called()
        child.terminate.assert_called_once()

    def test_interrupted_countdown_still_closes_tunnel(self):
        child, wait = Mock(), Mock(side_effect=KeyboardInterrupt)
        child.poll.return_value = None
        with self.assertRaises(KeyboardInterrupt):
            checker.cleanup(child, True, wait)
        child.terminate.assert_called_once()

    def test_stubborn_child_is_killed(self):
        child = Mock()
        child.poll.return_value = None
        child.wait.side_effect = [subprocess.TimeoutExpired("ssh", 3), None]
        checker.cleanup(child, False)
        child.kill.assert_called_once()

    def test_no_existing_process_is_touched(self):
        checker.cleanup(None, True, Mock())
        child = Mock()
        child.poll.return_value = 0
        checker.cleanup(child, False)
        child.terminate.assert_not_called()

    def test_proxy_stopped_means_no_network_request(self):
        child = Mock()
        child.poll.return_value = 1
        with patch.object(checker.subprocess, "run") as run:
            with self.assertRaises(RuntimeError):
                checker.Checker(1080, child).curl("https://clinic.example/")
            run.assert_not_called()

    def test_every_curl_request_has_explicit_proxy_no_bypass_and_pinned_ip(self):
        child = Mock()
        child.poll.return_value = None
        with patch.object(checker.subprocess, "run", return_value=Mock(returncode=7, stdout="")) as run:
            checker.Checker(1080, child).curl("https://clinic.example/", "8.8.8.8")
            args = run.call_args.args[0]
            self.assertEqual(args[0:2], ["curl", "-q"])
            self.assertEqual(args[args.index("--proxy") + 1], "socks5h://127.0.0.1:1080")
            self.assertEqual(args[args.index("--noproxy") + 1], "")
            self.assertEqual(args[args.index("--connect-to") + 1], "clinic.example:443:8.8.8.8:443")
            self.assertNotIn("--location", args)
            self.assertNotIn("--insecure", args)

    def test_private_dns_never_contacts_provider(self):
        child = Mock()
        client = checker.Checker(1080, child)
        client.curl = Mock(return_value=(200, {}, '{"Answer":[{"type":1,"data":"127.0.0.1"}]}', 0))
        with self.assertRaises(ValueError):
            client.resolve_public("clinic.example")
        self.assertEqual(client.curl.call_count, 1)
        self.assertTrue(client.curl.call_args.args[0].startswith("https://dns.google/"))

    def test_firewall_stays_unconfirmed(self):
        client = checker.Checker(1080, Mock())
        client.resolve_public = Mock(return_value="8.8.8.8")
        client.curl = Mock(return_value=(403, {}, "Denied", 0))
        result = client.check({"id": "test", "url": "https://clinic.example/"})
        self.assertEqual(result["status"], "unconfirmed")

    def test_foreign_redirect_is_not_followed(self):
        client = checker.Checker(1080, Mock())
        client.resolve_public = Mock(return_value="8.8.8.8")
        client.curl = Mock(return_value=(301, {"location": "https://foreign.example/"}, "", 0))
        self.assertEqual(client.check({"id": "test", "url": "https://clinic.example/"})["status"], "unexpected_redirect")
        self.assertEqual(client.curl.call_count, 1)


if __name__ == "__main__":
    unittest.main()