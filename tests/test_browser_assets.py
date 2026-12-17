from hashlib import sha256
from io import BytesIO
from unittest.mock import Mock

from scripts import browser_assets


def test_first_download_creates_cache_and_reuses_it(tmp_path, monkeypatch):
    cache = tmp_path / ".assets"
    monkeypatch.setattr(browser_assets, "ASSETS", cache)
    data = b"sample dependency"
    download = Mock(return_value=BytesIO(data))
    monkeypatch.setattr(browser_assets, "urlopen", download)
    asset = ("worker.js", "test-package@1/worker.js")
    expected = ("worker.js", sha256(data).hexdigest())

    assert browser_assets.load(asset) == expected
    assert (cache / "worker.js").read_bytes() == data
    assert browser_assets.load(asset) == expected
    download.assert_called_once()
