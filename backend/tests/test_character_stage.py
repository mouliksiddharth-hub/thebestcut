"""
Character Stage Backend Tests
Tests for the new Character Stage text modalities:
- POST /api/agency/projects/{id}/character/write
- POST /api/agency/projects/{id}/character/upload
- POST /api/agency/projects/{id}/character/reference
- POST /api/agency/projects/{id}/character/enhance
- POST /api/agency/projects/{id}/character/generate
- GET /api/agency/projects/{id}/character/references
- DELETE /api/agency/projects/{id}/character/references/{ref_id}
- PUT /api/agency/projects/{id}/characters/{char_id}/profile
- Existing character endpoints (lock, status, delete, ai-suggest, undo-changes)
"""

import pytest
import requests
import os
import tempfile

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://bestcut-continue.preview.emergentagent.com')
SESSION_TOKEN = "test_script_session_1775719117702"
PROJECT_ID = "proj_test_script"

@pytest.fixture
def auth_headers():
    return {"Authorization": f"Bearer {SESSION_TOKEN}"}

@pytest.fixture
def api_client():
    session = requests.Session()
    session.headers.update({
        "Authorization": f"Bearer {SESSION_TOKEN}",
        "Content-Type": "application/json"
    })
    return session


class TestAuthAndProject:
    """Verify auth and project access"""
    
    def test_auth_valid(self, auth_headers):
        """Auth with session token returns 200"""
        response = requests.get(f"{BASE_URL}/api/agency/me", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "user" in data
        assert data["user"]["user_id"] == "test-script-1775719117702"
        print(f"✓ Auth valid: user_id={data['user']['user_id']}")
    
    def test_project_exists(self, auth_headers):
        """Project exists and is in character stage"""
        response = requests.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["project_id"] == PROJECT_ID
        assert data["current_stage"] == "character"
        print(f"✓ Project exists: current_stage={data['current_stage']}")


class TestCharacterWriteAPI:
    """Test POST /api/agency/projects/{id}/character/write"""
    
    def test_write_character_success(self, api_client):
        """Write character creates character with source='manual'"""
        payload = {
            "name": "TEST_Written_Character",
            "description": "A test character created via write endpoint",
            "traits": "Friendly, outgoing, creative",
            "appearance": "Tall, dark hair, casual clothing"
        }
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/write", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["source"] == "manual"
        assert data["name"] == "TEST_Written_Character"
        assert data["description"] == "A test character created via write endpoint"
        assert data["traits"] == "Friendly, outgoing, creative"
        assert data["appearance"] == "Tall, dark hair, casual clothing"
        assert data["status"] == "pending"
        assert data["locked"] == False
        assert "character_id" in data
        assert "version" in data
        print(f"✓ Write character: id={data['character_id']}, version={data['version']}, source={data['source']}")
    
    def test_write_character_minimal(self, api_client):
        """Write character with only name and description"""
        payload = {
            "name": "TEST_Minimal_Character",
            "description": "Just a basic description"
        }
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/write", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["source"] == "manual"
        assert data["name"] == "TEST_Minimal_Character"
        assert data["traits"] == ""  # Optional field defaults to empty
        assert data["appearance"] == ""  # Optional field defaults to empty
        print(f"✓ Write minimal character: id={data['character_id']}")
    
    def test_write_character_no_auth(self):
        """Write character without auth returns 401"""
        payload = {"name": "Test", "description": "Test"}
        response = requests.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/write", json=payload)
        assert response.status_code == 401
        print("✓ Write character without auth returns 401")


class TestCharacterUploadAPI:
    """Test POST /api/agency/projects/{id}/character/upload"""
    
    def test_upload_character_txt(self, auth_headers):
        """Upload .txt file creates character with source='uploaded'"""
        # Create a temp file
        content = b"Character: TEST_Uploaded_Character\nDescription: A character from uploaded file\nTraits: Bold, adventurous"
        files = {"file": ("test_char.txt", content, "text/plain")}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/upload",
            headers=headers,
            files=files
        )
        assert response.status_code == 200
        data = response.json()
        assert data["source"] == "uploaded"
        assert data["source_file"] == "test_char.txt"
        assert "TEST_Uploaded_Character" in data["description"] or "test_char" in data["name"]
        assert data["status"] == "pending"
        print(f"✓ Upload character: id={data['character_id']}, source_file={data['source_file']}")
    
    def test_upload_character_no_file(self, auth_headers):
        """Upload without file returns 400"""
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/upload",
            headers=auth_headers
        )
        assert response.status_code == 400
        print("✓ Upload without file returns 400")


class TestCharacterReferenceAPI:
    """Test character reference endpoints"""
    
    def test_upload_reference(self, auth_headers):
        """Upload reference doc creates reference with extracted text"""
        content = b"TEST Reference: Brand ambassadors should be diverse and relatable."
        files = {"file": ("test_ref.txt", content, "text/plain")}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/reference",
            headers=headers,
            files=files
        )
        assert response.status_code == 200
        data = response.json()
        assert "ref_id" in data
        assert data["original_name"] == "test_ref.txt"
        assert "TEST Reference" in data["extracted_text"]
        print(f"✓ Upload reference: ref_id={data['ref_id']}")
        return data["ref_id"]
    
    def test_list_references(self, auth_headers):
        """List references returns array"""
        response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/references",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 1  # At least the original reference
        print(f"✓ List references: count={len(data)}")
    
    def test_delete_reference(self, auth_headers):
        """Delete reference removes it"""
        # First upload a reference to delete
        content = b"TEST Delete Reference"
        files = {"file": ("delete_me.txt", content, "text/plain")}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        upload_response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/reference",
            headers=headers,
            files=files
        )
        assert upload_response.status_code == 200
        ref_id = upload_response.json()["ref_id"]
        
        # Now delete it
        delete_response = requests.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/references/{ref_id}",
            headers=auth_headers
        )
        assert delete_response.status_code == 200
        assert delete_response.json()["deleted"] == True
        print(f"✓ Delete reference: ref_id={ref_id}")


class TestCharacterGenerateAPI:
    """Test POST /api/agency/projects/{id}/character/generate"""
    
    def test_generate_character(self, auth_headers):
        """AI Generate creates character with source='ai_generated'"""
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/generate",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["source"] == "ai_generated"
        assert "name" in data
        assert "description" in data
        assert data["status"] == "pending"
        print(f"✓ Generate character: id={data['character_id']}, name={data['name']}")


class TestCharacterEnhanceAPI:
    """Test POST /api/agency/projects/{id}/character/enhance"""
    
    def test_enhance_character(self, api_client, auth_headers):
        """AI Enhance creates enhanced version with source='ai_enhanced'"""
        # First get a character to enhance
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        # Find a character with text content to enhance
        char_to_enhance = None
        for c in chars:
            if c.get("description") and not c.get("locked"):
                char_to_enhance = c
                break
        
        if not char_to_enhance:
            pytest.skip("No character with text content to enhance")
        
        payload = {"character_id": char_to_enhance["character_id"]}
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/enhance",
            json=payload
        )
        assert response.status_code == 200
        data = response.json()
        assert data["source"] == "ai_enhanced"
        assert "description" in data
        assert len(data["description"]) > len(char_to_enhance.get("description", ""))  # Enhanced should be longer
        print(f"✓ Enhance character: id={data['character_id']}, source={data['source']}")
    
    def test_enhance_invalid_character(self, api_client):
        """Enhance with invalid character_id returns 404"""
        payload = {"character_id": "invalid_char_id"}
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/enhance",
            json=payload
        )
        assert response.status_code == 404
        print("✓ Enhance invalid character returns 404")


class TestCharacterProfileAPI:
    """Test PUT /api/agency/projects/{id}/characters/{char_id}/profile"""
    
    def test_update_profile(self, api_client, auth_headers):
        """Update profile modifies character fields"""
        # Get a character to update
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        char_to_update = None
        for c in chars:
            if not c.get("locked"):
                char_to_update = c
                break
        
        if not char_to_update:
            pytest.skip("No unlocked character to update")
        
        char_id = char_to_update["character_id"]
        payload = {
            "name": "TEST_Updated_Name",
            "description": "Updated description via profile API",
            "traits": "Updated traits",
            "appearance": "Updated appearance"
        }
        
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}/profile",
            json=payload
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "TEST_Updated_Name"
        assert data["description"] == "Updated description via profile API"
        assert data["traits"] == "Updated traits"
        assert data["appearance"] == "Updated appearance"
        print(f"✓ Update profile: id={char_id}")


class TestExistingCharacterEndpoints:
    """Test existing character endpoints still work"""
    
    def test_list_characters(self, auth_headers):
        """List characters returns array with all versions"""
        response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        # Check we have characters with different sources
        sources = set(c.get("source") for c in data if c.get("source"))
        print(f"✓ List characters: count={len(data)}, sources={sources}")
    
    def test_lock_character(self, auth_headers):
        """Lock character sets locked=True and status=approved"""
        # Get an unlocked character
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        unlocked = [c for c in chars if not c.get("locked")]
        
        if not unlocked:
            pytest.skip("No unlocked character to lock")
        
        char_id = unlocked[0]["character_id"]
        response = requests.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}/lock",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        # Find the locked character
        locked_char = next((c for c in data if c["character_id"] == char_id), None)
        assert locked_char is not None
        assert locked_char["locked"] == True
        assert locked_char["status"] == "approved"
        print(f"✓ Lock character: id={char_id}")
        
        # Unlock it for other tests (lock another one)
        other_unlocked = [c for c in data if not c.get("locked") and c["character_id"] != char_id]
        if other_unlocked:
            requests.put(
                f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{other_unlocked[0]['character_id']}/lock",
                headers=auth_headers
            )
    
    def test_update_status(self, api_client, auth_headers):
        """Update status changes character status and tags"""
        # Get an unlocked character
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        unlocked = [c for c in chars if not c.get("locked")]
        
        if not unlocked:
            pytest.skip("No unlocked character")
        
        char_id = unlocked[0]["character_id"]
        payload = {
            "status": "changes_requested",
            "tags": ["Too perfect", "Needs realism"]
        }
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}/status",
            json=payload
        )
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "changes_requested"
        assert "Too perfect" in data["tags"]
        print(f"✓ Update status: id={char_id}, status={data['status']}")
    
    def test_undo_changes(self, auth_headers):
        """Undo changes reverts status to pending"""
        # Get a character with changes_requested status
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        changes_requested = [c for c in chars if c.get("status") == "changes_requested"]
        
        if not changes_requested:
            pytest.skip("No character with changes_requested status")
        
        char_id = changes_requested[0]["character_id"]
        response = requests.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}/undo-changes",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["character"]["status"] == "pending"
        assert data["character"]["tags"] == []
        print(f"✓ Undo changes: id={char_id}")
    
    def test_ai_suggestions(self, api_client, auth_headers):
        """AI suggestions returns suggestions array"""
        # Get a character
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        
        if not chars:
            pytest.skip("No characters")
        
        char_id = chars[0]["character_id"]
        payload = {"feedback": ""}
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}/ai-suggest",
            json=payload
        )
        assert response.status_code == 200
        data = response.json()
        assert "suggestions" in data
        assert isinstance(data["suggestions"], list)
        print(f"✓ AI suggestions: count={len(data['suggestions'])}")
    
    def test_delete_character(self, auth_headers):
        """Delete unlocked character succeeds"""
        # First create a character to delete
        content = b"TEST Delete Character"
        files = {"file": ("delete_char.txt", content, "text/plain")}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        upload_response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/character/upload",
            headers=headers,
            files=files
        )
        assert upload_response.status_code == 200
        char_id = upload_response.json()["character_id"]
        
        # Now delete it
        delete_response = requests.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}",
            headers=auth_headers
        )
        assert delete_response.status_code == 200
        assert delete_response.json()["deleted"] == True
        print(f"✓ Delete character: id={char_id}")
    
    def test_delete_locked_character_fails(self, auth_headers):
        """Delete locked character returns 400"""
        # Get a locked character
        chars_response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        chars = chars_response.json()
        locked = [c for c in chars if c.get("locked")]
        
        if not locked:
            pytest.skip("No locked character")
        
        char_id = locked[0]["character_id"]
        response = requests.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}",
            headers=auth_headers
        )
        assert response.status_code == 400
        print(f"✓ Delete locked character returns 400")


class TestCharacterSourceLabels:
    """Verify all characters have valid source labels"""
    
    def test_all_sources_valid(self, auth_headers):
        """All characters have valid source field"""
        response = requests.get(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            headers=auth_headers
        )
        assert response.status_code == 200
        chars = response.json()
        
        valid_sources = {"manual", "uploaded", "ai_generated", "ai_enhanced", None}
        for char in chars:
            source = char.get("source")
            assert source in valid_sources or source is None, f"Invalid source: {source}"
        
        # Count by source
        source_counts = {}
        for char in chars:
            source = char.get("source", "image")
            source_counts[source] = source_counts.get(source, 0) + 1
        
        print(f"✓ All sources valid: {source_counts}")


class TestResetStage:
    """Test reset stage endpoint for character"""
    
    def test_reset_stage_clears_characters(self, auth_headers):
        """Reset character stage clears all characters and references"""
        # This is a destructive test, so we skip it to preserve test data
        pytest.skip("Skipping reset test to preserve test data")
        
        # If we wanted to test it:
        # response = requests.delete(
        #     f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/character/reset",
        #     headers=auth_headers
        # )
        # assert response.status_code == 200


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
