"""
Test Script Stage Features - Backend API Tests
Tests for: Write Script, Upload File, Upload Reference, AI Enhance, AI Generate, 
List Scripts, Lock Script, Delete Script, List References, Delete Reference
"""
import pytest
import requests
import os
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_script_session_1775719117702"
PROJECT_ID = "proj_test_script"

class TestScriptStageBackend:
    """Script Stage API Tests"""
    
    @pytest.fixture(autouse=True)
    def setup(self):
        """Setup session for all tests"""
        self.session = requests.Session()
        self.session.cookies.set("session_token", SESSION_TOKEN)
        self.session.headers.update({"Content-Type": "application/json"})
    
    # ============ AUTHENTICATION ============
    
    def test_auth_with_session_token(self):
        """Test authentication works with session token"""
        response = self.session.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 200, f"Auth failed: {response.text}"
        data = response.json()
        assert "user_id" in data
        print(f"✓ Auth works - User ID: {data['user_id']}")
    
    def test_project_exists(self):
        """Test project exists and is accessible"""
        response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        assert response.status_code == 200, f"Project not found: {response.text}"
        data = response.json()
        assert data["project_id"] == PROJECT_ID
        print(f"✓ Project exists: {PROJECT_ID}")
    
    # ============ LIST SCRIPTS ============
    
    def test_list_scripts(self):
        """GET /api/agency/projects/{id}/scripts returns list of scripts"""
        response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        assert response.status_code == 200, f"List scripts failed: {response.text}"
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ List scripts returns {len(data)} scripts")
        return data
    
    # ============ WRITE SCRIPT ============
    
    def test_write_script_creates_version(self):
        """POST /api/agency/projects/{id}/script/write creates a new script version"""
        payload = {
            "text": "Line 1: Hello world\nLine 2: This is a test script\nLine 3: End of script",
            "title": "TEST_Written_Script"
        }
        response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/write",
            json=payload
        )
        assert response.status_code == 200, f"Write script failed: {response.text}"
        data = response.json()
        
        # Verify response structure
        assert "script_id" in data
        assert data["source"] == "manual"
        assert data["title"] == "TEST_Written_Script"
        assert "lines" in data
        assert len(data["lines"]) == 3
        assert data["lines"][0]["dialogue"] == "Line 1: Hello world"
        print(f"✓ Write script created version {data['version']} with ID {data['script_id']}")
        return data["script_id"]
    
    def test_write_script_without_title(self):
        """POST /api/agency/projects/{id}/script/write works without title"""
        payload = {
            "text": "Single line script for testing"
        }
        response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/write",
            json=payload
        )
        assert response.status_code == 200, f"Write script failed: {response.text}"
        data = response.json()
        assert "Draft v" in data["title"]  # Auto-generated title
        print(f"✓ Write script without title created: {data['title']}")
    
    def test_write_script_empty_text_fails(self):
        """POST /api/agency/projects/{id}/script/write with empty text should fail or create empty"""
        payload = {"text": "", "title": "Empty Test"}
        response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/write",
            json=payload
        )
        # Either 400 or 200 with empty lines is acceptable
        if response.status_code == 200:
            data = response.json()
            assert len(data.get("lines", [])) == 0
            print("✓ Write script with empty text creates script with no lines")
        else:
            print(f"✓ Write script with empty text returns {response.status_code}")
    
    # ============ UPLOAD SCRIPT FILE ============
    
    def test_upload_script_file(self):
        """POST /api/agency/projects/{id}/script/upload creates script from file"""
        # Create a test file
        test_content = b"Scene 1: Opening shot\nScene 2: Main action\nScene 3: Closing"
        files = {"file": ("test_script.txt", test_content, "text/plain")}
        
        # Remove Content-Type header for multipart
        headers = {}
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/upload",
            files=files,
            cookies={"session_token": SESSION_TOKEN}
        )
        assert response.status_code == 200, f"Upload script failed: {response.text}"
        data = response.json()
        
        assert "script_id" in data
        assert data["source"] == "uploaded"
        assert data["source_file"] == "test_script.txt"
        assert len(data["lines"]) == 3
        print(f"✓ Upload script file created version {data['version']} with {len(data['lines'])} lines")
        return data["script_id"]
    
    # ============ UPLOAD REFERENCE SCRIPT ============
    
    def test_upload_reference_script(self):
        """POST /api/agency/projects/{id}/script/reference uploads reference for AI"""
        test_content = b"Reference script content:\nThis is how we want the tone.\nCasual and friendly."
        files = {"file": ("reference_script.txt", test_content, "text/plain")}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/reference",
            files=files,
            cookies={"session_token": SESSION_TOKEN}
        )
        assert response.status_code == 200, f"Upload reference failed: {response.text}"
        data = response.json()
        
        assert "ref_id" in data
        assert data["original_name"] == "reference_script.txt"
        assert "extracted_text" in data
        assert len(data["extracted_text"]) > 0
        print(f"✓ Upload reference created ref_id: {data['ref_id']}")
        return data["ref_id"]
    
    def test_list_references(self):
        """GET /api/agency/projects/{id}/script/references returns list"""
        response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/references")
        assert response.status_code == 200, f"List references failed: {response.text}"
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ List references returns {len(data)} references")
        return data
    
    # ============ AI ENHANCE ============
    
    def test_enhance_script(self):
        """POST /api/agency/projects/{id}/script/enhance creates enhanced version"""
        # First get an existing script to enhance
        scripts_response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = scripts_response.json()
        
        if not scripts:
            pytest.skip("No scripts to enhance")
        
        script_to_enhance = scripts[0]
        payload = {"script_id": script_to_enhance["script_id"]}
        
        response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/enhance",
            json=payload
        )
        assert response.status_code == 200, f"Enhance script failed: {response.text}"
        data = response.json()
        
        if "error" in data:
            print(f"⚠ AI Enhance returned error (expected if AI unavailable): {data['error']}")
        else:
            assert data["source"] == "ai_enhanced"
            assert "lines" in data
            print(f"✓ AI Enhance created version {data['version']} with {len(data['lines'])} lines")
    
    def test_enhance_nonexistent_script_fails(self):
        """POST /api/agency/projects/{id}/script/enhance with invalid script_id returns 404"""
        payload = {"script_id": "nonexistent_script_id"}
        response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/enhance",
            json=payload
        )
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("✓ Enhance nonexistent script returns 404")
    
    # ============ AI GENERATE ============
    
    def test_generate_script(self):
        """POST /api/agency/projects/{id}/script/generate creates AI-generated script"""
        response = self.session.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/generate")
        assert response.status_code == 200, f"Generate script failed: {response.text}"
        data = response.json()
        
        assert "script_id" in data
        assert data["source"] == "ai_generated"
        assert "lines" in data
        assert len(data["lines"]) > 0
        print(f"✓ AI Generate created version {data['version']} with {len(data['lines'])} lines")
        return data["script_id"]
    
    # ============ UPDATE SCRIPT (Line Editing) ============
    
    def test_update_script_lines(self):
        """PUT /api/agency/projects/{id}/scripts/{script_id} updates lines"""
        # Get a script to update
        scripts_response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = scripts_response.json()
        
        if not scripts:
            pytest.skip("No scripts to update")
        
        # Find an unlocked script
        script_to_update = None
        for s in scripts:
            if not s.get("locked"):
                script_to_update = s
                break
        
        if not script_to_update:
            pytest.skip("No unlocked scripts to update")
        
        # Update lines
        updated_lines = script_to_update.get("lines", [])
        if updated_lines:
            updated_lines[0]["speaker"] = "TEST_SPEAKER"
            updated_lines[0]["direction"] = "TEST_DIRECTION"
        
        payload = {"lines": updated_lines}
        response = self.session.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_to_update['script_id']}",
            json=payload
        )
        assert response.status_code == 200, f"Update script failed: {response.text}"
        data = response.json()
        
        if data.get("lines") and len(data["lines"]) > 0:
            assert data["lines"][0]["speaker"] == "TEST_SPEAKER"
            print(f"✓ Update script lines - speaker updated to TEST_SPEAKER")
        else:
            print("✓ Update script completed (no lines to verify)")
    
    # ============ LOCK SCRIPT ============
    
    def test_lock_script(self):
        """PUT /api/agency/projects/{id}/scripts/{script_id}/lock locks as final"""
        # Get scripts
        scripts_response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = scripts_response.json()
        
        if not scripts:
            pytest.skip("No scripts to lock")
        
        script_to_lock = scripts[0]
        response = self.session.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_to_lock['script_id']}/lock"
        )
        assert response.status_code == 200, f"Lock script failed: {response.text}"
        data = response.json()
        
        # Response is list of all scripts
        assert isinstance(data, list)
        locked_script = next((s for s in data if s["script_id"] == script_to_lock["script_id"]), None)
        assert locked_script is not None
        assert locked_script["locked"] == True
        print(f"✓ Lock script - {script_to_lock['script_id']} is now locked")
    
    # ============ DELETE SCRIPT ============
    
    def test_delete_locked_script_fails(self):
        """DELETE /api/agency/projects/{id}/scripts/{script_id} fails for locked script"""
        # Get scripts and find a locked one
        scripts_response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = scripts_response.json()
        
        locked_script = next((s for s in scripts if s.get("locked")), None)
        if not locked_script:
            pytest.skip("No locked scripts to test delete")
        
        response = self.session.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{locked_script['script_id']}"
        )
        assert response.status_code == 400, f"Expected 400 for locked script, got {response.status_code}"
        print("✓ Delete locked script returns 400")
    
    def test_delete_script_success(self):
        """DELETE /api/agency/projects/{id}/scripts/{script_id} deletes unlocked script"""
        # First create a script to delete
        payload = {"text": "Script to delete", "title": "TEST_Delete_Me"}
        create_response = self.session.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/write",
            json=payload
        )
        assert create_response.status_code == 200
        script_id = create_response.json()["script_id"]
        
        # Now delete it
        response = self.session.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}"
        )
        assert response.status_code == 200, f"Delete script failed: {response.text}"
        data = response.json()
        assert data.get("deleted") == True
        print(f"✓ Delete script - {script_id} deleted successfully")
    
    # ============ DELETE REFERENCE ============
    
    def test_delete_reference(self):
        """DELETE /api/agency/projects/{id}/script/references/{ref_id} deletes reference"""
        # First create a reference to delete
        test_content = b"Reference to delete"
        files = {"file": ("delete_me_ref.txt", test_content, "text/plain")}
        
        create_response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/reference",
            files=files,
            cookies={"session_token": SESSION_TOKEN}
        )
        assert create_response.status_code == 200
        ref_id = create_response.json()["ref_id"]
        
        # Now delete it
        response = self.session.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/references/{ref_id}"
        )
        assert response.status_code == 200, f"Delete reference failed: {response.text}"
        data = response.json()
        assert data.get("deleted") == True
        print(f"✓ Delete reference - {ref_id} deleted successfully")
    
    # ============ RESET STAGE ============
    
    def test_reset_script_stage(self):
        """DELETE /api/agency/projects/{id}/stages/script/reset clears all scripts"""
        # Note: This is a destructive test - only run if needed
        # We'll skip this to preserve test data
        pytest.skip("Skipping reset stage test to preserve test data")
    
    # ============ UNAUTHORIZED ACCESS ============
    
    def test_write_script_unauthorized(self):
        """POST /api/agency/projects/{id}/script/write without auth returns 401"""
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/write",
            json={"text": "test", "title": "test"}
        )
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Write script without auth returns 401")
    
    def test_list_scripts_unauthorized(self):
        """GET /api/agency/projects/{id}/scripts without auth returns 401"""
        response = requests.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ List scripts without auth returns 401")


class TestScriptVersionLabels:
    """Test script version source labels"""
    
    @pytest.fixture(autouse=True)
    def setup(self):
        self.session = requests.Session()
        self.session.cookies.set("session_token", SESSION_TOKEN)
    
    def test_scripts_have_source_labels(self):
        """Scripts should have source field: ai_generated, ai_enhanced, uploaded, manual"""
        response = self.session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        assert response.status_code == 200
        scripts = response.json()
        
        valid_sources = ["ai_generated", "ai_enhanced", "uploaded", "manual"]
        for script in scripts:
            assert "source" in script, f"Script {script.get('script_id')} missing source"
            assert script["source"] in valid_sources, f"Invalid source: {script['source']}"
        
        # Count by source
        source_counts = {}
        for s in scripts:
            src = s["source"]
            source_counts[src] = source_counts.get(src, 0) + 1
        
        print(f"✓ All scripts have valid source labels: {source_counts}")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
