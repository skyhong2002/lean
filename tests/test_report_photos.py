"""Run offline with python3 -B -m unittest discover -s tests -p test_report_photos.py."""
import base64
from io import BytesIO
import unittest
from unittest.mock import patch

from PIL import Image
from server import reportPhotos


class ReportPhotos(unittest.TestCase):
    @patch.object(reportPhotos, "HTTPSConnection")
    def test_only_publisher_image_roots(self, connection):
        for url in (
            "http://attach.setn.com/newsimages/a.jpg",
            "https://attach.setn.com.example.org/newsimages/a.jpg",
            "https://user@attach.setn.com/newsimages/a.jpg",
            "https://attach.setn.com:8443/newsimages/a.jpg",
            "https://attach.setn.com/newsimages/%2e%2e/a.jpg",
            "https://attach.setn.com/not-news/a.jpg",
        ):
            self.assertIsNone(reportPhotos.fetch("setn", url))
        self.assertIsNone(reportPhotos.fetch("musou", "https://storage.googleapis.com/other/a.jpg"))
        self.assertIsNone(reportPhotos.fetch("udn", "https://attach.setn.com/newsimages/a.jpg"))
        connection.assert_not_called()

    @patch.object(reportPhotos, "HTTPSConnection")
    def test_reject_redirects_and_large_bodies(self, connection):
        url = "https://attach.setn.com/newsimages/a.jpg"
        response = connection.return_value.getresponse.return_value.__enter__.return_value
        response.status = 301
        self.assertIsNone(reportPhotos.fetch("setn", url))
        connection.assert_called_once()
        response.status = 200
        headers = {"Content-Type": "image/jpeg", "Content-Length": str(reportPhotos.MAX_BYTES + 1)}
        response.getheader.side_effect = headers.get
        self.assertIsNone(reportPhotos.fetch("setn", url))
        response.read1.assert_not_called()
        del headers["Content-Length"]
        with patch.object(reportPhotos, "MAX_BYTES", 3):
            response.read1.side_effect = [b"12", b"34", b""]
            self.assertIsNone(reportPhotos.fetch("setn", url))

    def test_thumbnails_keep_aspect_and_strip_metadata(self):
        source = BytesIO()
        image = Image.new("RGB", (1200, 800))
        exif = image.getexif()
        exif[315] = "test"
        image.save(source, "JPEG", exif=exif)
        uri = reportPhotos.thumbnail(source.getvalue())
        self.assertTrue(uri.startswith("data:image/webp;base64,"))
        data = base64.b64decode(uri.split(",")[1], validate=True)
        self.assertLessEqual(len(data), reportPhotos.MAX_THUMB)
        with Image.open(BytesIO(data), formats=["WEBP"]) as thumb:
            self.assertEqual(thumb.size, (480, 320))
            self.assertFalse(thumb.getexif())
