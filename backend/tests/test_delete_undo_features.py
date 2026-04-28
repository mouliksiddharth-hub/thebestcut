"""
Test suite for Delete and Undo features:
1. Character delete - only creator can delete, locked chars cannot be deleted
2. Character undo changes - reverts status to pending, clears tags, deletes feedback comment
3. Brief attachment delete - only uploader can delete
4. Storyboard reference delete - only uploader can delete
5. Production file delete - only uploader can delete
6. Comment delete - only author can delete
"""

import pytest
import requests
import os
import uuid

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Test credentials from iteration_6.json
TEST_SESSION_TOKEN = "test_session_agency_1775713349835"
TEST_USER_ID = "test-user-agency-1775713349835"
TEST_PROJECT_ID = "proj_efd172f2996d"
LOCKED_CHARACTER_ID = "char_11ed9dd558e4"
CHANGES_REQUESTED_CHARACTER_ID = "char_e8f55c10a486"


@pytest.fixture
def api_client():
    """Shared requests session with auth"""
    session = requests.Session()
    session.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {TEST_SESSION_TOKEN}"
    })
    return session


@pytest.fixture
def second_user_client():
    """Create a second test user for owner check tests"""
    # Create second user in MongoDB
    import subprocess
    result = subprocess.run([
        "mongosh", "--quiet", "--eval", f"""
        use('test_database');
        var userId = 'test-user-second-{uuid.uuid4().hex[:8]}';
        var sessionToken = 'test_session_second_{uuid.uuid4().hex[:8]}';
        db.users.insertOne({{
            user_id: userId,
            email: 'second.user@test.com',
            name: 'Second User',
            picture: '',
            tier: 'starter',
            credits_remaining: 2,
            created_at: new Date()
        }});
        db.user_sessions.insertOne({{
            user_id: userId,
            session_token: sessionToken,
            expires_at: new Date(Date.now() + 7*24*60*60*1000),
            created_at: new Date()
        }});
        // Add to agency
        db.agency_members.insertOne({{
            agency_id: 'agency_275b238c9677',
            user_id: userId,
            email: 'second.user@test.com',
            name: 'Second User',
            role: 'admin',
            joined_at: new Date().toISOString()
        }});
        print(JSON.stringify({{userId: userId, sessionToken: sessionToken}}));
        """
    ], capture_output=True, text=True)
    
    import json
    try:
        data = json.loads(result.stdout.strip().split('\n')[-1])
        session = requests.Session()
        session.headers.update({
            "Content-Type": "application/json",
            "Authorization": f"Bearer {data['sessionToken']}"
        })
        session.user_id = data['userId']
        session.session_token = data['sessionToken']
        yield session
        
        # Cleanup
        subprocess.run([
            "mongosh", "--quiet", "--eval", f"""
            use('test_database');
            db.users.deleteOne({{user_id: '{data['userId']}'}});
            db.user_sessions.deleteOne({{session_token: '{data['sessionToken']}'}});
            db.agency_members.deleteOne({{user_id: '{data['userId']}'}});
            """
        ])
    except:
        pytest.skip("Could not create second test user")


class TestCharacterDelete:
    """Test character delete functionality"""
    
    def test_delete_locked_character_fails(self, api_client):
        """Locked characters cannot be deleted"""
        response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{LOCKED_CHARACTER_ID}"
        )
        assert response.status_code == 400, f"Expected 400 for locked char, got {response.status_code}"
        data = response.json()
        assert "locked" in data.get("detail", "").lower() or "cannot delete" in data.get("detail", "").lower()
        print(f"✓ Locked character delete correctly rejected: {data.get('detail')}")
    
    def test_delete_character_by_creator(self, api_client):
        """Creator can delete their own unlocked character"""
        # First create a new character
        upload_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json={"image_url": "/api/uploads/test_delete.jpg", "notes": "Test delete char"}
        )
        assert upload_response.status_code == 200
        char_id = upload_response.json()["character_id"]
        print(f"✓ Created test character: {char_id}")
        
        # Delete it
        delete_response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}"
        )
        assert delete_response.status_code == 200
        data = delete_response.json()
        assert data.get("deleted") == True
        print(f"✓ Creator successfully deleted character: {char_id}")
        
        # Verify it's gone
        chars_response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters"
        )
        char_ids = [c["character_id"] for c in chars_response.json()]
        assert char_id not in char_ids
        print(f"✓ Character verified deleted from database")
    
    def test_delete_character_not_found(self, api_client):
        """Deleting non-existent character returns 404"""
        response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/char_nonexistent123"
        )
        assert response.status_code == 404
        print(f"✓ Non-existent character delete returns 404")


class TestCharacterUndoChanges:
    """Test undo changes functionality"""
    
    def test_undo_changes_on_changes_requested_character(self, api_client):
        """Undo changes reverts status to pending, clears tags, deletes feedback comment"""
        # First create a character and set it to changes_requested with a comment
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json={"image_url": "/api/uploads/test_undo.jpg", "notes": "Test undo char"}
        )
        assert create_response.status_code == 200
        char_id = create_response.json()["character_id"]
        print(f"✓ Created test character: {char_id}")
        
        # Set status to changes_requested with tags
        status_response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}/status",
            json={"status": "changes_requested", "tags": ["Too perfect", "Needs realism"]}
        )
        assert status_response.status_code == 200
        print(f"✓ Set character status to changes_requested with tags")
        
        # Add a feedback comment
        comment_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments",
            json={"stage": "character", "target_id": char_id, "text": "Please fix this", "mentions": []}
        )
        assert comment_response.status_code == 200
        comment_id = comment_response.json()["comment_id"]
        print(f"✓ Added feedback comment: {comment_id}")
        
        # Now undo changes
        undo_response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}/undo-changes"
        )
        assert undo_response.status_code == 200
        data = undo_response.json()
        
        # Verify status reverted to pending
        assert data["character"]["status"] == "pending"
        print(f"✓ Status reverted to pending")
        
        # Verify tags cleared
        assert data["character"]["tags"] == []
        print(f"✓ Tags cleared")
        
        # Verify comment was deleted
        assert data.get("deleted_comment") == comment_id
        print(f"✓ Feedback comment deleted: {comment_id}")
        
        # Cleanup - delete the test character
        api_client.delete(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}")
    
    def test_undo_changes_on_pending_character_fails(self, api_client):
        """Cannot undo changes on a character that's not in changes_requested status"""
        # Create a character (default status is pending)
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json={"image_url": "/api/uploads/test_undo_fail.jpg", "notes": "Test undo fail"}
        )
        assert create_response.status_code == 200
        char_id = create_response.json()["character_id"]
        
        # Try to undo changes on pending character
        undo_response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}/undo-changes"
        )
        assert undo_response.status_code == 400
        data = undo_response.json()
        assert "no change request" in data.get("detail", "").lower()
        print(f"✓ Undo on pending character correctly rejected: {data.get('detail')}")
        
        # Cleanup
        api_client.delete(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}")


class TestCommentDelete:
    """Test comment delete functionality"""
    
    def test_delete_own_comment(self, api_client):
        """Author can delete their own comment"""
        # Create a comment
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments",
            json={"stage": "character", "text": "Test comment to delete", "mentions": []}
        )
        assert create_response.status_code == 200
        comment_id = create_response.json()["comment_id"]
        print(f"✓ Created test comment: {comment_id}")
        
        # Delete it
        delete_response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments/{comment_id}"
        )
        assert delete_response.status_code == 200
        data = delete_response.json()
        assert data.get("deleted") == True
        print(f"✓ Author successfully deleted comment")
    
    def test_delete_comment_not_found(self, api_client):
        """Deleting non-existent comment returns 404"""
        response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments/cmt_nonexistent123"
        )
        assert response.status_code == 404
        print(f"✓ Non-existent comment delete returns 404")


class TestBriefAttachmentDelete:
    """Test brief attachment delete functionality"""
    
    def test_delete_own_brief_attachment(self, api_client):
        """Uploader can delete their own brief attachment"""
        # Get existing attachments
        list_response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/brief/attachments"
        )
        attachments = list_response.json()
        
        # Find one uploaded by our test user
        own_attachment = None
        for att in attachments:
            if att.get("uploaded_by") == TEST_USER_ID:
                own_attachment = att
                break
        
        if own_attachment:
            # Try to delete it
            delete_response = api_client.delete(
                f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/brief/attachments/{own_attachment['attachment_id']}"
            )
            assert delete_response.status_code == 200
            print(f"✓ Uploader successfully deleted brief attachment: {own_attachment['attachment_id']}")
        else:
            print("⚠ No own brief attachments found to test delete")
            pytest.skip("No own brief attachments to test")


class TestStoryboardReferenceDelete:
    """Test storyboard reference delete functionality"""
    
    def test_delete_own_storyboard_reference(self, api_client):
        """Uploader can delete their own storyboard reference"""
        # Get existing references
        list_response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/storyboard/references"
        )
        refs = list_response.json()
        
        # Find one uploaded by our test user
        own_ref = None
        for ref in refs:
            if ref.get("uploaded_by") == TEST_USER_ID:
                own_ref = ref
                break
        
        if own_ref:
            delete_response = api_client.delete(
                f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/storyboard/references/{own_ref['ref_id']}"
            )
            assert delete_response.status_code == 200
            print(f"✓ Uploader successfully deleted storyboard reference: {own_ref['ref_id']}")
        else:
            print("⚠ No own storyboard references found to test delete")
            pytest.skip("No own storyboard references to test")


class TestProductionFileDelete:
    """Test production file delete functionality"""
    
    def test_delete_own_production_file(self, api_client):
        """Uploader can delete their own production file"""
        # Get existing production files
        list_response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/production"
        )
        files = list_response.json()
        
        # Find one uploaded by our test user
        own_file = None
        for f in files:
            if f.get("uploaded_by") == TEST_USER_ID:
                own_file = f
                break
        
        if own_file:
            delete_response = api_client.delete(
                f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/production/{own_file['file_id']}"
            )
            assert delete_response.status_code == 200
            print(f"✓ Uploader successfully deleted production file: {own_file['file_id']}")
        else:
            print("⚠ No own production files found to test delete")
            pytest.skip("No own production files to test")


class TestOwnerCheckFailures:
    """Test that non-owners cannot delete others' uploads"""
    
    def test_cannot_delete_others_character(self, api_client, second_user_client):
        """Non-creator cannot delete another user's character"""
        # Create a character with first user
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json={"image_url": "/api/uploads/test_owner.jpg", "notes": "Test owner check"}
        )
        assert create_response.status_code == 200
        char_id = create_response.json()["character_id"]
        print(f"✓ Created character with first user: {char_id}")
        
        # Try to delete with second user
        delete_response = second_user_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}"
        )
        assert delete_response.status_code == 403
        data = delete_response.json()
        assert "uploader" in data.get("detail", "").lower() or "only" in data.get("detail", "").lower()
        print(f"✓ Non-creator correctly rejected: {data.get('detail')}")
        
        # Cleanup with first user
        api_client.delete(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}")
    
    def test_cannot_delete_others_comment(self, api_client, second_user_client):
        """Non-author cannot delete another user's comment"""
        # Create a comment with first user
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments",
            json={"stage": "character", "text": "Test owner check comment", "mentions": []}
        )
        assert create_response.status_code == 200
        comment_id = create_response.json()["comment_id"]
        print(f"✓ Created comment with first user: {comment_id}")
        
        # Try to delete with second user
        delete_response = second_user_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments/{comment_id}"
        )
        assert delete_response.status_code == 403
        data = delete_response.json()
        assert "author" in data.get("detail", "").lower() or "only" in data.get("detail", "").lower()
        print(f"✓ Non-author correctly rejected: {data.get('detail')}")
        
        # Cleanup with first user
        api_client.delete(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments/{comment_id}")


class TestExistingCharacters:
    """Test the existing characters mentioned in the review request"""
    
    def test_locked_character_exists(self, api_client):
        """Verify locked character char_11ed9dd558e4 exists and is locked"""
        response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters"
        )
        assert response.status_code == 200
        chars = response.json()
        
        locked_char = next((c for c in chars if c["character_id"] == LOCKED_CHARACTER_ID), None)
        assert locked_char is not None, f"Locked character {LOCKED_CHARACTER_ID} not found"
        assert locked_char.get("locked") == True, "Character should be locked"
        assert locked_char.get("status") == "approved", "Locked character should be approved"
        print(f"✓ Locked character exists: {LOCKED_CHARACTER_ID}, status={locked_char['status']}, locked={locked_char['locked']}")
    
    def test_changes_requested_character_exists(self, api_client):
        """Verify changes_requested character char_e8f55c10a486 exists"""
        response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters"
        )
        assert response.status_code == 200
        chars = response.json()
        
        cr_char = next((c for c in chars if c["character_id"] == CHANGES_REQUESTED_CHARACTER_ID), None)
        assert cr_char is not None, f"Changes requested character {CHANGES_REQUESTED_CHARACTER_ID} not found"
        assert cr_char.get("status") == "changes_requested", "Character should have changes_requested status"
        assert cr_char.get("locked") == False, "Character should not be locked"
        print(f"✓ Changes requested character exists: {CHANGES_REQUESTED_CHARACTER_ID}, status={cr_char['status']}, locked={cr_char['locked']}")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
