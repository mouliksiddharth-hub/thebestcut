"""
Test suite for /api/upload endpoint with AI-powered image quality check.
Tests file upload, AI quality validation (product-only images), and file serving.
"""
import pytest
import requests
import os
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_sess_upload_123"
TEST_IMAGES_DIR = "/app/test_images"


class TestUploadEndpoint:
    """Tests for POST /api/upload - file upload with AI quality check"""

    def test_health_check(self):
        """Verify API is healthy before running tests"""
        response = requests.get(f"{BASE_URL}/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        print("✓ Health check passed")

    def test_auth_working(self):
        """Verify test session token is valid"""
        response = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["user_id"] == "test_user_upload"
        print(f"✓ Auth working - user: {data['email']}")

    def test_upload_product_image_passes_quality_check(self):
        """
        Upload a valid product image (perfume bottles) - should PASS AI quality check.
        Expected: 200 OK with url and filename in response.
        """
        image_path = f"{TEST_IMAGES_DIR}/product_image.jpg"
        assert os.path.exists(image_path), f"Test image not found: {image_path}"

        with open(image_path, "rb") as f:
            files = {"file": ("product.jpg", f, "image/jpeg")}
            response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        print(f"Product image upload response: {response.status_code} - {response.text[:200]}")
        
        # Should pass quality check
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "url" in data, "Response should contain 'url'"
        assert "filename" in data, "Response should contain 'filename'"
        assert data["url"].endswith(data["filename"]), "URL should end with filename"
        print(f"✓ Product image uploaded successfully: {data['filename']}")
        
        # Store for later test
        self.__class__.uploaded_filename = data["filename"]
        self.__class__.uploaded_url = data["url"]

    def test_upload_person_image_fails_quality_check(self):
        """
        Upload an image with a person/face - should FAIL AI quality check.
        Expected: 422 Unprocessable Entity with rejection reason.
        """
        image_path = f"{TEST_IMAGES_DIR}/person_image.jpg"
        assert os.path.exists(image_path), f"Test image not found: {image_path}"

        with open(image_path, "rb") as f:
            files = {"file": ("person.jpg", f, "image/jpeg")}
            response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        print(f"Person image upload response: {response.status_code} - {response.text[:300]}")
        
        # Should fail quality check with 422
        assert response.status_code == 422, f"Expected 422 for person image, got {response.status_code}: {response.text}"
        data = response.json()
        assert "detail" in data, "Response should contain 'detail' with rejection reason"
        assert "rejected" in data["detail"].lower() or "person" in data["detail"].lower() or "face" in data["detail"].lower(), \
            f"Rejection reason should mention person/face: {data['detail']}"
        print(f"✓ Person image correctly rejected: {data['detail']}")

    def test_upload_landscape_image_fails_quality_check(self):
        """
        Upload a landscape/nature image - should FAIL AI quality check.
        Expected: 422 Unprocessable Entity with rejection reason.
        """
        image_path = f"{TEST_IMAGES_DIR}/landscape_image.jpg"
        assert os.path.exists(image_path), f"Test image not found: {image_path}"

        with open(image_path, "rb") as f:
            files = {"file": ("landscape.jpg", f, "image/jpeg")}
            response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        print(f"Landscape image upload response: {response.status_code} - {response.text[:300]}")
        
        # Should fail quality check with 422
        assert response.status_code == 422, f"Expected 422 for landscape image, got {response.status_code}: {response.text}"
        data = response.json()
        assert "detail" in data, "Response should contain 'detail' with rejection reason"
        print(f"✓ Landscape image correctly rejected: {data['detail']}")

    def test_upload_rejects_non_image_file(self):
        """
        Upload a non-image file (text file) - should be rejected with 400.
        """
        # Create a simple text file
        text_content = b"This is not an image file"
        files = {"file": ("test.txt", text_content, "text/plain")}
        
        response = requests.post(
            f"{BASE_URL}/api/upload",
            files=files,
            headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
        )

        print(f"Non-image upload response: {response.status_code} - {response.text}")
        
        assert response.status_code == 400, f"Expected 400 for non-image file, got {response.status_code}"
        data = response.json()
        assert "detail" in data
        assert "invalid" in data["detail"].lower() or "allowed" in data["detail"].lower()
        print(f"✓ Non-image file correctly rejected: {data['detail']}")

    def test_upload_rejects_large_file(self):
        """
        Upload a file larger than 10MB - should be rejected with 400.
        """
        # Create a large fake image (11MB of zeros with JPEG header)
        large_content = b'\xff\xd8\xff\xe0' + b'\x00' * (11 * 1024 * 1024)
        files = {"file": ("large.jpg", large_content, "image/jpeg")}
        
        response = requests.post(
            f"{BASE_URL}/api/upload",
            files=files,
            headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
        )

        print(f"Large file upload response: {response.status_code} - {response.text[:200]}")
        
        assert response.status_code == 400, f"Expected 400 for large file, got {response.status_code}"
        data = response.json()
        assert "detail" in data
        assert "large" in data["detail"].lower() or "10mb" in data["detail"].lower() or "size" in data["detail"].lower()
        print(f"✓ Large file correctly rejected: {data['detail']}")


class TestUploadServing:
    """Tests for GET /api/uploads/{filename} - serving uploaded files"""

    def test_serve_uploaded_file(self):
        """
        Verify that uploaded files can be retrieved via GET /api/uploads/{filename}.
        First upload a product image, then retrieve it.
        """
        # First upload a valid product image
        image_path = f"{TEST_IMAGES_DIR}/product_image.jpg"
        with open(image_path, "rb") as f:
            original_content = f.read()
            f.seek(0)
            files = {"file": ("serve_test.jpg", f, "image/jpeg")}
            upload_response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        if upload_response.status_code != 200:
            pytest.skip(f"Upload failed, skipping serve test: {upload_response.text}")

        filename = upload_response.json()["filename"]
        
        # Now retrieve the file
        get_response = requests.get(f"{BASE_URL}/api/uploads/{filename}")
        
        assert get_response.status_code == 200, f"Expected 200, got {get_response.status_code}"
        assert get_response.headers.get("content-type") == "image/jpeg", \
            f"Expected image/jpeg content-type, got {get_response.headers.get('content-type')}"
        assert len(get_response.content) > 0, "Response should have content"
        print(f"✓ File served successfully: {filename} ({len(get_response.content)} bytes)")

    def test_serve_nonexistent_file_returns_404(self):
        """
        Request a non-existent file - should return 404.
        """
        response = requests.get(f"{BASE_URL}/api/uploads/nonexistent_file_12345.jpg")
        
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("✓ Non-existent file correctly returns 404")


class TestUploadFileTypes:
    """Tests for different image file types"""

    def test_upload_png_image(self):
        """
        Upload a PNG image - should be accepted if it's a valid product image.
        Note: We're using the same product image but with PNG content-type.
        """
        image_path = f"{TEST_IMAGES_DIR}/product_image.jpg"
        with open(image_path, "rb") as f:
            # Send as PNG (backend checks content-type header)
            files = {"file": ("product.png", f, "image/png")}
            response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        # PNG is an allowed type
        print(f"PNG upload response: {response.status_code}")
        # The AI check might pass or fail based on actual content
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}"
        print(f"✓ PNG file type handled correctly")

    def test_upload_webp_image(self):
        """
        Upload a WebP image - should be accepted if it's a valid product image.
        """
        image_path = f"{TEST_IMAGES_DIR}/product_image.jpg"
        with open(image_path, "rb") as f:
            files = {"file": ("product.webp", f, "image/webp")}
            response = requests.post(
                f"{BASE_URL}/api/upload",
                files=files,
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"}
            )

        print(f"WebP upload response: {response.status_code}")
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}"
        print(f"✓ WebP file type handled correctly")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
