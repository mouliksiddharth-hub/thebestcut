"""
Tests for Logo Upload and URL Validation endpoints
- POST /api/upload/logo - Logo upload (PNG/SVG only, AI quality check on PNG)
- POST /api/validate-url - URL validation for product and logo images
"""
import pytest
import requests
import os
import base64
from io import BytesIO
from PIL import Image

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_sess_upload_123"

@pytest.fixture
def auth_headers():
    return {
        "Cookie": f"session_token={SESSION_TOKEN}",
        "Authorization": f"Bearer {SESSION_TOKEN}"
    }

# ============ LOGO UPLOAD TESTS ============

class TestLogoUpload:
    """Tests for POST /api/upload/logo endpoint"""
    
    def test_logo_upload_rejects_jpg(self, auth_headers):
        """Logo upload should reject JPG files with 400 error"""
        # Create a simple JPG image
        img = Image.new('RGB', (100, 100), color='red')
        buffer = BytesIO()
        img.save(buffer, format='JPEG')
        buffer.seek(0)
        
        files = {'file': ('test_logo.jpg', buffer, 'image/jpeg')}
        response = requests.post(f"{BASE_URL}/api/upload/logo", files=files, headers=auth_headers)
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "detail" in data
        assert "PNG or SVG" in data["detail"], f"Error should mention PNG/SVG requirement: {data['detail']}"
        print(f"✓ Logo upload correctly rejects JPG: {data['detail']}")
    
    def test_logo_upload_accepts_png(self, auth_headers):
        """Logo upload should accept PNG files and run AI quality check"""
        # Create a simple PNG image (solid color - may fail AI check but should not fail format check)
        img = Image.new('RGBA', (200, 100), color=(255, 0, 0, 255))
        buffer = BytesIO()
        img.save(buffer, format='PNG')
        buffer.seek(0)
        
        files = {'file': ('test_logo.png', buffer, 'image/png')}
        response = requests.post(f"{BASE_URL}/api/upload/logo", files=files, headers=auth_headers)
        
        # Should either pass (200) or fail AI check (422), but NOT format error (400)
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}: {response.text}"
        
        if response.status_code == 200:
            data = response.json()
            assert "url" in data
            assert "filename" in data
            assert data["filename"].startswith("logo_")
            print(f"✓ Logo upload accepted PNG: {data['url']}")
        else:
            data = response.json()
            assert "detail" in data
            print(f"✓ Logo upload PNG format accepted, AI check rejected: {data['detail']}")
    
    def test_logo_upload_accepts_svg(self, auth_headers):
        """Logo upload should accept SVG files (no AI check for SVG)"""
        svg_content = b'''<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
            <rect width="100" height="100" fill="blue"/>
            <text x="50" y="50" text-anchor="middle" fill="white">LOGO</text>
        </svg>'''
        
        files = {'file': ('test_logo.svg', BytesIO(svg_content), 'image/svg+xml')}
        response = requests.post(f"{BASE_URL}/api/upload/logo", files=files, headers=auth_headers)
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "url" in data
        assert "filename" in data
        assert data["filename"].startswith("logo_")
        assert data["filename"].endswith(".svg")
        print(f"✓ Logo upload accepted SVG: {data['url']}")
    
    def test_logo_upload_rejects_webp(self, auth_headers):
        """Logo upload should reject WebP files"""
        img = Image.new('RGB', (100, 100), color='green')
        buffer = BytesIO()
        img.save(buffer, format='WEBP')
        buffer.seek(0)
        
        files = {'file': ('test_logo.webp', buffer, 'image/webp')}
        response = requests.post(f"{BASE_URL}/api/upload/logo", files=files, headers=auth_headers)
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "PNG or SVG" in data["detail"]
        print(f"✓ Logo upload correctly rejects WebP: {data['detail']}")


# ============ URL VALIDATION TESTS ============

class TestValidateUrl:
    """Tests for POST /api/validate-url endpoint"""
    
    # Test images from the review request
    PRODUCT_IMAGE_PASS = "https://images.unsplash.com/photo-1541643600914-78b084683601?w=400"  # perfume
    PERSON_IMAGE_FAIL = "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400"  # person
    
    def test_validate_product_url_accepts_clean_product(self, auth_headers):
        """Product URL validation should accept clean product images"""
        response = requests.post(
            f"{BASE_URL}/api/validate-url",
            json={"url": self.PRODUCT_IMAGE_PASS, "check_type": "product"},
            headers=auth_headers
        )
        
        # May pass or fail AI check, but should not fail on URL download
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}: {response.text}"
        
        if response.status_code == 200:
            data = response.json()
            assert "url" in data
            assert "filename" in data
            print(f"✓ Product URL validation passed: {data['url']}")
        else:
            data = response.json()
            print(f"✓ Product URL downloaded, AI check result: {data['detail']}")
    
    def test_validate_product_url_rejects_person_image(self, auth_headers):
        """Product URL validation should reject images with people"""
        response = requests.post(
            f"{BASE_URL}/api/validate-url",
            json={"url": self.PERSON_IMAGE_FAIL, "check_type": "product"},
            headers=auth_headers
        )
        
        # Should fail AI check (422) - person images are not valid products
        assert response.status_code == 422, f"Expected 422 for person image, got {response.status_code}: {response.text}"
        data = response.json()
        assert "detail" in data
        assert "rejected" in data["detail"].lower() or "person" in data["detail"].lower() or "people" in data["detail"].lower() or "face" in data["detail"].lower()
        print(f"✓ Product URL validation correctly rejected person image: {data['detail']}")
    
    def test_validate_logo_url_requires_png_or_svg(self, auth_headers):
        """Logo URL validation should only accept PNG or SVG"""
        # Try with a JPG URL (should fail)
        jpg_url = "https://images.unsplash.com/photo-1541643600914-78b084683601?w=400"  # This is JPG
        
        response = requests.post(
            f"{BASE_URL}/api/validate-url",
            json={"url": jpg_url, "check_type": "logo"},
            headers=auth_headers
        )
        
        # Should fail because it's not PNG/SVG
        assert response.status_code == 400, f"Expected 400 for JPG logo URL, got {response.status_code}: {response.text}"
        data = response.json()
        assert "PNG or SVG" in data["detail"]
        print(f"✓ Logo URL validation correctly rejects non-PNG/SVG: {data['detail']}")
    
    def test_validate_url_invalid_check_type(self, auth_headers):
        """URL validation should reject invalid check_type"""
        response = requests.post(
            f"{BASE_URL}/api/validate-url",
            json={"url": "https://example.com/image.jpg", "check_type": "invalid"},
            headers=auth_headers
        )
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "check_type" in data["detail"].lower() or "product" in data["detail"].lower()
        print(f"✓ URL validation correctly rejects invalid check_type: {data['detail']}")
    
    def test_validate_url_invalid_url(self, auth_headers):
        """URL validation should handle invalid URLs gracefully"""
        response = requests.post(
            f"{BASE_URL}/api/validate-url",
            json={"url": "https://invalid-domain-that-does-not-exist-12345.com/image.jpg", "check_type": "product"},
            headers=auth_headers
        )
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "detail" in data
        print(f"✓ URL validation handles invalid URL: {data['detail']}")


# ============ PRODUCT UPLOAD TESTS (existing functionality) ============

class TestProductUpload:
    """Tests for POST /api/upload endpoint (product images)"""
    
    def test_product_upload_accepts_jpg(self, auth_headers):
        """Product upload should accept JPG files"""
        img = Image.new('RGB', (200, 200), color='white')
        # Add some variation to avoid "blank image" rejection
        for i in range(50, 150):
            for j in range(50, 150):
                img.putpixel((i, j), (100, 100, 100))
        
        buffer = BytesIO()
        img.save(buffer, format='JPEG')
        buffer.seek(0)
        
        files = {'file': ('product.jpg', buffer, 'image/jpeg')}
        response = requests.post(f"{BASE_URL}/api/upload", files=files, headers=auth_headers)
        
        # Should either pass (200) or fail AI check (422), but NOT format error (400)
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}: {response.text}"
        print(f"✓ Product upload accepts JPG format (status: {response.status_code})")
    
    def test_product_upload_accepts_png(self, auth_headers):
        """Product upload should accept PNG files"""
        img = Image.new('RGBA', (200, 200), color=(255, 255, 255, 255))
        buffer = BytesIO()
        img.save(buffer, format='PNG')
        buffer.seek(0)
        
        files = {'file': ('product.png', buffer, 'image/png')}
        response = requests.post(f"{BASE_URL}/api/upload", files=files, headers=auth_headers)
        
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}: {response.text}"
        print(f"✓ Product upload accepts PNG format (status: {response.status_code})")
    
    def test_product_upload_accepts_webp(self, auth_headers):
        """Product upload should accept WebP files"""
        img = Image.new('RGB', (200, 200), color='white')
        buffer = BytesIO()
        img.save(buffer, format='WEBP')
        buffer.seek(0)
        
        files = {'file': ('product.webp', buffer, 'image/webp')}
        response = requests.post(f"{BASE_URL}/api/upload", files=files, headers=auth_headers)
        
        assert response.status_code in [200, 422], f"Expected 200 or 422, got {response.status_code}: {response.text}"
        print(f"✓ Product upload accepts WebP format (status: {response.status_code})")
    
    def test_product_upload_rejects_svg(self, auth_headers):
        """Product upload should reject SVG files"""
        svg_content = b'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
        
        files = {'file': ('product.svg', BytesIO(svg_content), 'image/svg+xml')}
        response = requests.post(f"{BASE_URL}/api/upload", files=files, headers=auth_headers)
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        print(f"✓ Product upload correctly rejects SVG")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
