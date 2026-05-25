import requests
import sys
import json
import os
from datetime import datetime

class TheBestCutAPITester:
    def __init__(self, base_url=None):
        # Pull base URL from env so the literal isn't hardcoded in source.
        # Falls back to localhost for direct test invocations.
        self.base_url = base_url or os.environ.get("TEST_BASE_URL", "http://localhost:8001")
        self.api_url = f"{self.base_url}/api"
        self.token = None
        self.tests_run = 0
        self.tests_passed = 0
        self.failed_tests = []

    def run_test(self, name, method, endpoint, expected_status, data=None, headers=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        test_headers = {'Content-Type': 'application/json'}
        if headers:
            test_headers.update(headers)
        if self.token:
            test_headers['Authorization'] = f'Bearer {self.token}'

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=test_headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=test_headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=test_headers, timeout=10)
            elif method == 'DELETE':
                response = requests.delete(url, headers=test_headers, timeout=10)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    response_data = response.json()
                    if isinstance(response_data, list):
                        print(f"   Response: List with {len(response_data)} items")
                    elif isinstance(response_data, dict):
                        print(f"   Response keys: {list(response_data.keys())}")
                    return True, response_data
                except:
                    return True, response.text
            else:
                self.failed_tests.append({
                    "test": name,
                    "expected": expected_status,
                    "actual": response.status_code,
                    "response": response.text[:200]
                })
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                print(f"   Response: {response.text[:200]}")
                return False, {}

        except Exception as e:
            self.failed_tests.append({
                "test": name,
                "error": str(e)
            })
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_health_check(self):
        """Test health check endpoints"""
        print("\n=== HEALTH CHECK TESTS ===")
        
        # Test root endpoint
        success1, _ = self.run_test(
            "Root endpoint",
            "GET",
            "",
            200
        )
        
        # Test health endpoint
        success2, _ = self.run_test(
            "Health endpoint",
            "GET",
            "health",
            200
        )
        
        return success1 and success2

    def test_public_apis(self):
        """Test public APIs that don't require authentication"""
        print("\n=== PUBLIC API TESTS ===")
        
        # Test templates API
        success1, templates_data = self.run_test(
            "Templates API",
            "GET",
            "templates",
            200
        )
        
        if success1 and isinstance(templates_data, list):
            print(f"   ✓ Found {len(templates_data)} templates")
            live_templates = [t for t in templates_data if t.get('is_live', False)]
            coming_soon = [t for t in templates_data if not t.get('is_live', False)]
            print(f"   ✓ Live templates: {len(live_templates)}")
            print(f"   ✓ Coming soon: {len(coming_soon)}")
            
            # Verify expected template structure
            if templates_data:
                template = templates_data[0]
                required_fields = ['template_id', 'name', 'description', 'is_live']
                missing_fields = [field for field in required_fields if field not in template]
                if missing_fields:
                    print(f"   ⚠️  Missing fields in template: {missing_fields}")
                else:
                    print(f"   ✓ Template structure is correct")
        
        # Test samples API
        success2, samples_data = self.run_test(
            "Samples API",
            "GET",
            "samples",
            200
        )
        
        if success2 and isinstance(samples_data, list):
            print(f"   ✓ Found {len(samples_data)} sample videos")
            if samples_data:
                sample = samples_data[0]
                required_fields = ['id', 'template', 'industry', 'video_url', 'thumbnail_url']
                missing_fields = [field for field in required_fields if field not in sample]
                if missing_fields:
                    print(f"   ⚠️  Missing fields in sample: {missing_fields}")
                else:
                    print(f"   ✓ Sample structure is correct")
        
        # Test pricing API
        success3, pricing_data = self.run_test(
            "Pricing API",
            "GET",
            "pricing",
            200
        )
        
        if success3 and isinstance(pricing_data, dict):
            print(f"   ✓ Found {len(pricing_data)} pricing tiers")
            expected_tiers = ['starter', 'pro', 'agency']
            found_tiers = list(pricing_data.keys())
            missing_tiers = [tier for tier in expected_tiers if tier not in found_tiers]
            if missing_tiers:
                print(f"   ⚠️  Missing pricing tiers: {missing_tiers}")
            else:
                print(f"   ✓ All expected pricing tiers found")
        
        return success1 and success2 and success3

    def test_auth_endpoints(self):
        """Test authentication endpoints (without actual auth)"""
        print("\n=== AUTH ENDPOINT TESTS ===")
        
        # Test /auth/me without token (should return 401)
        success1, _ = self.run_test(
            "Auth me (no token)",
            "GET",
            "auth/me",
            401
        )
        
        # Test session endpoint with invalid session_id
        success2, _ = self.run_test(
            "Session endpoint (invalid)",
            "POST",
            "auth/session",
            401,
            data={"session_id": "invalid_session"}
        )
        
        return success1 and success2

    def test_protected_endpoints(self):
        """Test protected endpoints without auth (should return 401)"""
        print("\n=== PROTECTED ENDPOINT TESTS ===")
        
        endpoints_to_test = [
            ("Dashboard stats", "GET", "dashboard/stats"),
            ("Generations list", "GET", "generations"),
            ("Account info", "GET", "account"),
            ("Media library", "GET", "library")
        ]
        
        all_success = True
        for name, method, endpoint in endpoints_to_test:
            success, _ = self.run_test(
                f"{name} (no auth)",
                method,
                endpoint,
                401
            )
            all_success = all_success and success
        
        return all_success

    def test_specific_template_endpoint(self):
        """Test specific template endpoint"""
        print("\n=== SPECIFIC TEMPLATE TESTS ===")
        
        # Test valid template
        success1, _ = self.run_test(
            "Get UGC with product template",
            "GET",
            "templates/ugc_with_product",
            200
        )
        
        # Test invalid template
        success2, _ = self.run_test(
            "Get invalid template",
            "GET",
            "templates/nonexistent",
            404
        )
        
        return success1 and success2

def main():
    print("🚀 Starting TheBestCut API Tests")
    print("=" * 50)
    
    tester = TheBestCutAPITester()
    
    # Run all test suites
    health_ok = tester.test_health_check()
    public_ok = tester.test_public_apis()
    auth_ok = tester.test_auth_endpoints()
    protected_ok = tester.test_protected_endpoints()
    template_ok = tester.test_specific_template_endpoint()
    
    # Print summary
    print("\n" + "=" * 50)
    print("📊 TEST SUMMARY")
    print("=" * 50)
    print(f"Tests passed: {tester.tests_passed}/{tester.tests_run}")
    print(f"Success rate: {(tester.tests_passed/tester.tests_run)*100:.1f}%")
    
    if tester.failed_tests:
        print("\n❌ FAILED TESTS:")
        for failure in tester.failed_tests:
            print(f"  - {failure.get('test', 'Unknown')}")
            if 'error' in failure:
                print(f"    Error: {failure['error']}")
            else:
                print(f"    Expected: {failure.get('expected')}, Got: {failure.get('actual')}")
    
    # Test suite results
    print(f"\n🏥 Health Check: {'✅' if health_ok else '❌'}")
    print(f"🌐 Public APIs: {'✅' if public_ok else '❌'}")
    print(f"🔐 Auth Endpoints: {'✅' if auth_ok else '❌'}")
    print(f"🛡️  Protected Endpoints: {'✅' if protected_ok else '❌'}")
    print(f"📋 Template Endpoints: {'✅' if template_ok else '❌'}")
    
    # Return appropriate exit code
    return 0 if tester.tests_passed == tester.tests_run else 1

if __name__ == "__main__":
    sys.exit(main())