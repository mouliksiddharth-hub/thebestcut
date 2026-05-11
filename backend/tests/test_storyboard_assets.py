"""
Test Storyboard Asset Library and Scene Feedback Features
Tests:
- POST /api/agency/projects/{id}/storyboard/assets - upload asset to library
- GET /api/agency/projects/{id}/storyboard/assets - list assets
- DELETE /api/agency/projects/{id}/storyboard/assets/{asset_id} - delete asset (owner-gated)
- PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/assets - assign assets to scene
- PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - set feedback/tags/status per scene
- Scene auto-creation for uploaded storyboards (scenes starts empty, endpoints auto-create scene[0])
- POST /api/agency/projects/{id}/storyboard/upload - upload storyboard file
- GET /api/agency/projects/{id}/storyboards - list storyboard versions
"""

import pytest
import requests
import os
import io
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = os.environ.get('TEST_SESSION_TOKEN', 'sess_storyboard_1775725494931')
PROJECT_ID = os.environ.get('TEST_PROJECT_ID', 'proj_6b5c402ca123')


@pytest.fixture(scope="module")
def api_client():
    """Shared requests session with auth"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    session.cookies.set("session_token", SESSION_TOKEN)
    return session


@pytest.fixture(scope="module")
def auth_headers():
    """Auth headers for multipart requests"""
    return {"Cookie": f"session_token={SESSION_TOKEN}"}


class TestAuthAndProject:
    """Verify auth and project access"""
    
    def test_auth_works(self, api_client):
        """Test that session token is valid"""
        response = api_client.get(f"{BASE_URL}/api/agency/me")
        assert response.status_code == 200, f"Auth failed: {response.text}"
        data = response.json()
        assert "user" in data or "agency" in data
        print(f"Auth OK - User: {data.get('user', {}).get('name', 'Unknown')}")
    
    def test_project_exists(self, api_client):
        """Test that project is accessible"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        assert response.status_code == 200, f"Project not found: {response.text}"
        data = response.json()
        assert data.get("project_id") == PROJECT_ID
        print(f"Project OK - Name: {data.get('name')}")


class TestStoryboardUpload:
    """Test storyboard upload endpoint"""
    
    def test_upload_storyboard_image(self, auth_headers):
        """POST /api/agency/projects/{id}/storyboard/upload - upload storyboard file"""
        # Create a simple test image (1x1 PNG)
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("test_storyboard.png", io.BytesIO(png_data), "image/png")}
        data = {"notes": "Test storyboard upload"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data=data,
            headers=auth_headers
        )
        assert response.status_code == 200, f"Upload failed: {response.text}"
        result = response.json()
        
        # Verify response structure
        assert "storyboard_id" in result
        assert result.get("source") == "uploaded"
        assert result.get("project_id") == PROJECT_ID
        assert "file_url" in result
        assert result.get("scenes") == []  # Uploaded storyboards start with empty scenes
        
        print(f"Storyboard uploaded: {result.get('storyboard_id')}, version: {result.get('version')}")
        return result.get("storyboard_id")
    
    def test_list_storyboards(self, api_client):
        """GET /api/agency/projects/{id}/storyboards - list storyboard versions"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards")
        assert response.status_code == 200, f"List failed: {response.text}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            sb = data[-1]
            assert "storyboard_id" in sb
            assert "version" in sb
            print(f"Found {len(data)} storyboard(s), latest: v{sb.get('version')}")
        return data


class TestAssetLibrary:
    """Test asset library CRUD operations"""
    
    @pytest.fixture(scope="class")
    def uploaded_asset_id(self, auth_headers):
        """Upload an asset and return its ID for subsequent tests"""
        # Create a simple test image
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("test_logo.png", io.BytesIO(png_data), "image/png")}
        data = {"label": "Test Logo Asset"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets",
            files=files,
            data=data,
            headers=auth_headers
        )
        assert response.status_code == 200, f"Asset upload failed: {response.text}"
        result = response.json()
        return result.get("asset_id")
    
    def test_upload_asset_to_library(self, auth_headers):
        """POST /api/agency/projects/{id}/storyboard/assets - upload asset to library"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("app_screen.png", io.BytesIO(png_data), "image/png")}
        data = {"label": "App Screen Mockup"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets",
            files=files,
            data=data,
            headers=auth_headers
        )
        assert response.status_code == 200, f"Upload failed: {response.text}"
        result = response.json()
        
        # Verify response structure
        assert "asset_id" in result
        assert result.get("label") == "App Screen Mockup"
        assert result.get("project_id") == PROJECT_ID
        assert "file_url" in result
        assert "uploaded_by" in result
        
        print(f"Asset uploaded: {result.get('asset_id')}, label: {result.get('label')}")
    
    def test_upload_asset_without_label_uses_filename(self, auth_headers):
        """POST /api/agency/projects/{id}/storyboard/assets - label defaults to filename"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("my_ui_mockup.png", io.BytesIO(png_data), "image/png")}
        data = {"label": ""}  # Empty label
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets",
            files=files,
            data=data,
            headers=auth_headers
        )
        assert response.status_code == 200, f"Upload failed: {response.text}"
        result = response.json()
        
        # Label should default to filename without extension
        assert result.get("label") == "my_ui_mockup"
        print(f"Asset label defaulted to: {result.get('label')}")
    
    def test_list_assets(self, api_client):
        """GET /api/agency/projects/{id}/storyboard/assets - list assets"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets")
        assert response.status_code == 200, f"List failed: {response.text}"
        data = response.json()
        
        assert isinstance(data, list)
        assert len(data) >= 1, "Expected at least 1 asset"
        
        # Verify asset structure
        asset = data[0]
        assert "asset_id" in asset
        assert "label" in asset
        assert "file_url" in asset
        assert "project_id" in asset
        
        print(f"Found {len(data)} asset(s)")
        return data
    
    def test_delete_asset_owner_only(self, api_client, uploaded_asset_id):
        """DELETE /api/agency/projects/{id}/storyboard/assets/{asset_id} - delete asset (owner-gated)"""
        response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets/{uploaded_asset_id}"
        )
        assert response.status_code == 200, f"Delete failed: {response.text}"
        result = response.json()
        assert result.get("deleted") == True
        print(f"Asset deleted: {uploaded_asset_id}")
    
    def test_delete_nonexistent_asset_returns_404(self, api_client):
        """DELETE /api/agency/projects/{id}/storyboard/assets/{asset_id} - 404 for nonexistent"""
        response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets/nonexistent_asset_id"
        )
        assert response.status_code == 404


class TestSceneAutoCreation:
    """Test that scene endpoints auto-create scene[0] for uploaded storyboards with empty scenes"""
    
    @pytest.fixture(scope="class")
    def storyboard_with_empty_scenes(self, auth_headers):
        """Upload a storyboard (starts with empty scenes array)"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("scene_test_sb.png", io.BytesIO(png_data), "image/png")}
        data = {"notes": "For scene auto-creation test"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data=data,
            headers=auth_headers
        )
        assert response.status_code == 200
        result = response.json()
        assert result.get("scenes") == [], "Uploaded storyboard should start with empty scenes"
        return result.get("storyboard_id")
    
    def test_update_scene_auto_creates_scene_0(self, api_client, storyboard_with_empty_scenes):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/0 - auto-creates scene[0]"""
        sb_id = storyboard_with_empty_scenes
        
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}/scenes/0",
            json={"visual": "Opening shot", "dialogue": "Hello world"}
        )
        assert response.status_code == 200, f"Update scene failed: {response.text}"
        result = response.json()
        
        # Verify scene was created
        scenes = result.get("scenes", [])
        assert len(scenes) >= 1, "Scene should have been auto-created"
        assert scenes[0].get("visual") == "Opening shot"
        assert scenes[0].get("dialogue") == "Hello world"
        print(f"Scene auto-created with visual: {scenes[0].get('visual')}")
    
    def test_update_scene_assets_auto_creates_scene_0(self, auth_headers):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/0/assets - auto-creates scene[0]"""
        # First upload a new storyboard
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("asset_test_sb.png", io.BytesIO(png_data), "image/png")}
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data={"notes": ""},
            headers=auth_headers
        )
        sb_id = response.json().get("storyboard_id")
        
        # Now try to assign assets to scene 0 (should auto-create)
        session = requests.Session()
        session.cookies.set("session_token", SESSION_TOKEN)
        
        response = session.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}/scenes/0/assets",
            json={"asset_ids": ["test_asset_1", "test_asset_2"]}
        )
        assert response.status_code == 200, f"Update scene assets failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert len(scenes) >= 1, "Scene should have been auto-created"
        assert scenes[0].get("asset_ids") == ["test_asset_1", "test_asset_2"]
        print(f"Scene auto-created with assets: {scenes[0].get('asset_ids')}")


class TestSceneAssets:
    """Test scene asset assignment"""
    
    @pytest.fixture(scope="class")
    def test_storyboard_id(self, auth_headers):
        """Create a storyboard with a scene for testing"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("scene_assets_test.png", io.BytesIO(png_data), "image/png")}
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data={"notes": ""},
            headers=auth_headers
        )
        sb_id = response.json().get("storyboard_id")
        
        # Create scene 0
        session = requests.Session()
        session.cookies.set("session_token", SESSION_TOKEN)
        session.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}/scenes/0",
            json={"visual": "Test scene"}
        )
        return sb_id
    
    @pytest.fixture(scope="class")
    def test_asset_ids(self, auth_headers):
        """Upload assets and return their IDs"""
        asset_ids = []
        for label in ["Logo", "App Screen"]:
            png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
            files = {"file": (f"{label.lower().replace(' ', '_')}.png", io.BytesIO(png_data), "image/png")}
            response = requests.post(
                f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets",
                files=files,
                data={"label": label},
                headers=auth_headers
            )
            asset_ids.append(response.json().get("asset_id"))
        return asset_ids
    
    def test_assign_assets_to_scene(self, api_client, test_storyboard_id, test_asset_ids):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/assets - assign assets"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{test_storyboard_id}/scenes/0/assets",
            json={"asset_ids": test_asset_ids}
        )
        assert response.status_code == 200, f"Assign assets failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert len(scenes) >= 1
        assert scenes[0].get("asset_ids") == test_asset_ids
        print(f"Assets assigned to scene: {test_asset_ids}")
    
    def test_toggle_assets_off(self, api_client, test_storyboard_id, test_asset_ids):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/assets - toggle off"""
        # Remove one asset
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{test_storyboard_id}/scenes/0/assets",
            json={"asset_ids": [test_asset_ids[0]]}  # Only keep first asset
        )
        assert response.status_code == 200
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert scenes[0].get("asset_ids") == [test_asset_ids[0]]
        print(f"Asset toggled off, remaining: {scenes[0].get('asset_ids')}")
    
    def test_clear_all_assets(self, api_client, test_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/assets - clear all"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{test_storyboard_id}/scenes/0/assets",
            json={"asset_ids": []}
        )
        assert response.status_code == 200
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert scenes[0].get("asset_ids") == []
        print("All assets cleared from scene")


class TestSceneFeedback:
    """Test scene feedback/status/tags"""
    
    @pytest.fixture(scope="class")
    def feedback_storyboard_id(self, auth_headers):
        """Create a storyboard with a scene for feedback testing"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        
        files = {"file": ("feedback_test.png", io.BytesIO(png_data), "image/png")}
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data={"notes": ""},
            headers=auth_headers
        )
        sb_id = response.json().get("storyboard_id")
        
        # Create scene 0
        session = requests.Session()
        session.cookies.set("session_token", SESSION_TOKEN)
        session.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}/scenes/0",
            json={"visual": "Feedback test scene", "status": "pending", "tags": [], "feedback_text": ""}
        )
        return sb_id
    
    def test_add_feedback_tags(self, api_client, feedback_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - add tags"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{feedback_storyboard_id}/scenes/0/feedback",
            json={"tags": ["Framing off", "Wrong tone"], "status": "pending"}
        )
        assert response.status_code == 200, f"Add tags failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert "Framing off" in scenes[0].get("tags", [])
        assert "Wrong tone" in scenes[0].get("tags", [])
        print(f"Tags added: {scenes[0].get('tags')}")
    
    def test_set_feedback_text_and_status(self, api_client, feedback_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - set feedback text"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{feedback_storyboard_id}/scenes/0/feedback",
            json={
                "status": "changes_requested",
                "feedback_text": "Please fix the framing and adjust the tone to be more upbeat"
            }
        )
        assert response.status_code == 200, f"Set feedback failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert scenes[0].get("status") == "changes_requested"
        assert "fix the framing" in scenes[0].get("feedback_text", "")
        print(f"Feedback set: status={scenes[0].get('status')}, text={scenes[0].get('feedback_text')[:50]}...")
    
    def test_undo_feedback_resets_status(self, api_client, feedback_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - undo (reset to pending)"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{feedback_storyboard_id}/scenes/0/feedback",
            json={"status": "pending", "feedback_text": ""}
        )
        assert response.status_code == 200, f"Undo feedback failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert scenes[0].get("status") == "pending"
        assert scenes[0].get("feedback_text") == ""
        print("Feedback undone - status reset to pending")
    
    def test_approve_scene(self, api_client, feedback_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - approve"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{feedback_storyboard_id}/scenes/0/feedback",
            json={"status": "approved", "tags": ["Perfect"]}
        )
        assert response.status_code == 200, f"Approve failed: {response.text}"
        result = response.json()
        
        scenes = result.get("scenes", [])
        assert scenes[0].get("status") == "approved"
        assert "Perfect" in scenes[0].get("tags", [])
        print("Scene approved with 'Perfect' tag")
    
    def test_feedback_invalid_scene_index_returns_400(self, api_client, feedback_storyboard_id):
        """PUT /api/agency/projects/{id}/storyboards/{sb_id}/scenes/{idx}/feedback - invalid index"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{feedback_storyboard_id}/scenes/99/feedback",
            json={"status": "pending"}
        )
        assert response.status_code == 400, f"Expected 400 for invalid scene index, got {response.status_code}"


class TestAuthRequired:
    """Test that endpoints require authentication"""
    
    def test_upload_asset_without_auth_returns_401(self):
        """POST /api/agency/projects/{id}/storyboard/assets - 401 without auth"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        files = {"file": ("test.png", io.BytesIO(png_data), "image/png")}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets",
            files=files,
            data={"label": "Test"}
        )
        assert response.status_code == 401
    
    def test_list_assets_without_auth_returns_401(self):
        """GET /api/agency/projects/{id}/storyboard/assets - 401 without auth"""
        response = requests.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/assets")
        assert response.status_code == 401
    
    def test_upload_storyboard_without_auth_returns_401(self):
        """POST /api/agency/projects/{id}/storyboard/upload - 401 without auth"""
        png_data = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82'
        files = {"file": ("test.png", io.BytesIO(png_data), "image/png")}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload",
            files=files,
            data={"notes": ""}
        )
        assert response.status_code == 401


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
