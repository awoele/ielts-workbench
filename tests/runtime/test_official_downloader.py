from __future__ import annotations

import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path


def catalog_for(
    body: bytes,
    *,
    media_type: str = "application/pdf",
    relative_path: str = "documents/example.pdf",
):
    from runtime.sources.catalog import parse_source_catalog

    return parse_source_catalog(
        {
            "schema_version": "source-catalog.v1",
            "catalog_id": "test-catalog-v1",
            "pack_id": "test-pack-v1",
            "version": "1.0.0",
            "verified_at": "2026-07-22T00:00:00Z",
            "publisher": "Test Publisher",
            "landing_url": "https://ielts.org/test",
            "terms_url": "https://ielts.org/legal/test",
            "usage": {
                "personal_use_only": True,
                "non_commercial_only": True,
                "credit_required": True,
                "redistribution_allowed": False,
                "modification_allowed": False,
                "note": "Test-only catalog.",
            },
            "assets": [
                {
                    "asset_id": "asset-one",
                    "url": "https://ielts.org/cdn/example.pdf",
                    "bytes": len(body),
                    "sha256": hashlib.sha256(body).hexdigest(),
                    "media_type": media_type,
                    "role": "question_document",
                    "relative_path": relative_path,
                }
            ],
        }
    )


class FakeResponse(io.BytesIO):
    def __init__(
        self,
        body: bytes,
        *,
        final_url: str,
        status: int = 200,
        content_type: str = "application/pdf",
    ) -> None:
        super().__init__(body)
        self.final_url = final_url
        self.status = status
        self.headers = {
            "Content-Type": content_type,
            "Last-Modified": "Wed, 22 Jul 2026 00:00:00 GMT",
        }

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback) -> None:
        self.close()


class ExplodingResponse(FakeResponse):
    def __init__(self, body: bytes, *, final_url: str) -> None:
        super().__init__(body, final_url=final_url)
        self._reads = 0

    def read(self, size: int = -1) -> bytes:
        self._reads += 1
        if self._reads > 1:
            raise OSError("simulated connection loss")
        return super().read(2)


class FakeTransport:
    def __init__(self, responses) -> None:
        self.responses = list(responses)
        self.calls: list[str] = []

    def open(self, url: str):
        self.calls.append(url)
        if not self.responses:
            raise AssertionError("unexpected network request")
        response = self.responses.pop(0)
        if isinstance(response, BaseException):
            raise response
        return response


class OfficialDownloaderTests(unittest.TestCase):
    PDF = b"%PDF-1.7\nlocked test body\n%%EOF\n"
    MP3 = b"ID3\x03\x00\x00\x00\x00\x00\x04test"
    NOW = "2026-07-22T01:02:03Z"

    def test_download_is_atomic_verified_and_manifested(self) -> None:
        from runtime.sources.downloader import sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        transport = FakeTransport(
            [FakeResponse(self.PDF, final_url=catalog.assets[0].url)]
        )
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            result = sync_catalog_to_directory(
                catalog, root, transport=transport, now=self.NOW
            )

            target = root / "documents" / "example.pdf"
            self.assertEqual(target.read_bytes(), self.PDF)
            self.assertEqual((result.downloaded, result.reused, result.changed), (1, 0, 0))
            self.assertFalse(any(root.rglob("*.part")))
            manifest = json.loads(result.manifest_path.read_text(encoding="utf-8"))
            asset = manifest["assets"][0]
            self.assertEqual(asset["observed_bytes"], len(self.PDF))
            self.assertEqual(asset["observed_sha256"], hashlib.sha256(self.PDF).hexdigest())
            self.assertEqual(asset["final_url"], catalog.assets[0].url)
            self.assertEqual(asset["response_content_type"], "application/pdf")
            self.assertEqual(asset["integrity_status"], "verified")

    def test_matching_local_file_is_reused_without_network(self) -> None:
        from runtime.sources.downloader import sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            target = root / "documents" / "example.pdf"
            target.parent.mkdir(parents=True)
            target.write_bytes(self.PDF)

            transport = FakeTransport([])
            result = sync_catalog_to_directory(
                catalog, root, transport=transport, now=self.NOW
            )

            self.assertEqual((result.downloaded, result.reused, result.changed), (0, 1, 0))
            self.assertEqual(transport.calls, [])

    def test_refresh_rechecks_the_locked_url_without_replacing_same_hash(self) -> None:
        from runtime.sources.downloader import sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            target = root / "documents" / "example.pdf"
            target.parent.mkdir(parents=True)
            target.write_bytes(self.PDF)
            original_mtime = target.stat().st_mtime_ns
            transport = FakeTransport(
                [FakeResponse(self.PDF, final_url=catalog.assets[0].url)]
            )

            result = sync_catalog_to_directory(
                catalog,
                root,
                transport=transport,
                refresh=True,
                now=self.NOW,
            )

            self.assertEqual((result.downloaded, result.reused, result.changed), (0, 1, 0))
            self.assertEqual(target.stat().st_mtime_ns, original_mtime)
            self.assertEqual(transport.calls, [catalog.assets[0].url])

    def test_changed_local_file_is_quarantined_before_replacement(self) -> None:
        from runtime.sources.downloader import sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            target = root / "documents" / "example.pdf"
            target.parent.mkdir(parents=True)
            target.write_bytes(b"%PDF-local-user-change")
            transport = FakeTransport(
                [FakeResponse(self.PDF, final_url=catalog.assets[0].url)]
            )

            result = sync_catalog_to_directory(
                catalog, root, transport=transport, now=self.NOW
            )

            self.assertEqual((result.downloaded, result.reused, result.changed), (1, 0, 1))
            self.assertEqual(target.read_bytes(), self.PDF)
            quarantined = list((root / "quarantine").glob("*local-mismatch*"))
            self.assertEqual(len(quarantined), 1)
            self.assertEqual(quarantined[0].read_bytes(), b"%PDF-local-user-change")

    def test_redirect_or_changed_upstream_content_is_rejected_and_quarantined(self) -> None:
        from runtime.sources.downloader import DownloadError, IntegrityError, sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            redirect = FakeTransport(
                [FakeResponse(self.PDF, final_url="https://ielts.org/cdn/elsewhere.pdf")]
            )
            with self.assertRaises(DownloadError):
                sync_catalog_to_directory(catalog, root, transport=redirect, now=self.NOW)
            self.assertFalse((root / "documents" / "example.pdf").exists())
            self.assertFalse(any(root.rglob("*.part")))

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            changed = b"%PDF-1.7\nchanged upstream\n%%EOF\n"
            transport = FakeTransport(
                [FakeResponse(changed, final_url=catalog.assets[0].url)]
            )
            with self.assertRaises(IntegrityError):
                sync_catalog_to_directory(catalog, root, transport=transport, now=self.NOW)
            quarantined = list((root / "quarantine").glob("*upstream-mismatch*"))
            self.assertEqual(len(quarantined), 1)
            self.assertEqual(quarantined[0].read_bytes(), changed)

    def test_pdf_and_mp3_magic_are_required(self) -> None:
        from runtime.sources.downloader import IntegrityError, sync_catalog_to_directory

        cases = (
            (b"not a pdf", "application/pdf", "documents/example.pdf"),
            (b"not an mp3", "audio/mpeg", "audio/example.mp3"),
        )
        for body, media_type, relative_path in cases:
            with self.subTest(media_type=media_type), tempfile.TemporaryDirectory() as temporary:
                catalog = catalog_for(
                    body, media_type=media_type, relative_path=relative_path
                )
                transport = FakeTransport(
                    [
                        FakeResponse(
                            body,
                            final_url=catalog.assets[0].url,
                            content_type=media_type,
                        )
                    ]
                )
                with self.assertRaises(IntegrityError):
                    sync_catalog_to_directory(
                        catalog, Path(temporary), transport=transport, now=self.NOW
                    )

    def test_size_limits_fail_before_or_during_download(self) -> None:
        from runtime.sources.downloader import SyncLimits, sync_catalog_to_directory
        from runtime.sources.integrity import IntegrityError

        catalog = catalog_for(self.PDF)
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaises(IntegrityError):
                sync_catalog_to_directory(
                    catalog,
                    Path(temporary),
                    transport=FakeTransport([]),
                    limits=SyncLimits(pdf_bytes=4, mp3_bytes=20, pack_bytes=100),
                    now=self.NOW,
                )
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaises(IntegrityError):
                sync_catalog_to_directory(
                    catalog,
                    Path(temporary),
                    transport=FakeTransport([]),
                    limits=SyncLimits(pdf_bytes=100, mp3_bytes=100, pack_bytes=4),
                    now=self.NOW,
                )

    def test_interrupted_download_removes_part_file(self) -> None:
        from runtime.sources.downloader import DownloadError, sync_catalog_to_directory

        catalog = catalog_for(self.PDF)
        transport = FakeTransport(
            [ExplodingResponse(self.PDF, final_url=catalog.assets[0].url)]
        )
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with self.assertRaises(DownloadError):
                sync_catalog_to_directory(catalog, root, transport=transport, now=self.NOW)
            self.assertFalse(any(root.rglob("*.part")))
            self.assertFalse((root / "documents" / "example.pdf").exists())


if __name__ == "__main__":
    unittest.main()
