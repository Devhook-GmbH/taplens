# Plan-only checks of the optional-account settings with mocked providers: no credentials, no state.
# Run in CI (ci.yml › tofu) and locally with `tofu init -backend=false && tofu test`.
mock_provider "cloudflare" {
  mock_data "cloudflare_zone" {
    defaults = { zone_id = "0123456789abcdef0123456789abcdef" }
  }
}
mock_provider "supabase" {}

variables {
  state_encryption_passphrase = "local-test-only-passphrase"
  cloudflare_account_id       = "acct"
  domain                      = "example.test"
  pages_project_name          = "web"
}

run "flag_off_creates_nothing" {
  command = plan
  assert {
    condition     = length(supabase_settings.auth) == 0
    error_message = "settings must not exist with the flag off"
  }
}

run "flag_on_configures_otp_smtp" {
  command = plan
  variables {
    enable_account_sync  = true
    supabase_project_ref = "abcdefghijklmnopqrst"
    resend_api_key       = "re_test_123"
    resend_from          = "TapLens <updates@example.test>"
  }
  assert {
    condition     = jsondecode(supabase_settings.auth[0].auth).smtp_admin_email == "updates@example.test"
    error_message = "sender address"
  }
  assert {
    condition     = jsondecode(supabase_settings.auth[0].auth).smtp_sender_name == "TapLens"
    error_message = "sender name"
  }
  assert {
    condition     = jsondecode(supabase_settings.auth[0].auth).mailer_otp_length == 6 && jsondecode(supabase_settings.auth[0].auth).smtp_port == "465"
    error_message = "otp length / port"
  }
  assert {
    condition     = strcontains(jsondecode(supabase_settings.auth[0].auth).mailer_templates_magic_link_content, "{{ .Token }}") && !strcontains(jsondecode(supabase_settings.auth[0].auth).mailer_templates_magic_link_content, "ConfirmationURL")
    error_message = "code-only template"
  }
  assert {
    condition     = supabase_settings.auth[0].project_ref == "abcdefghijklmnopqrst"
    error_message = "project ref"
  }
}

run "flag_on_without_project_ref_fails" {
  command = plan
  variables {
    enable_account_sync = true
    resend_api_key      = "re_test_123"
    resend_from         = "TapLens <updates@example.test>"
  }
  expect_failures = [supabase_settings.auth]
}

run "flag_on_with_bare_sender_fails" {
  command = plan
  variables {
    enable_account_sync  = true
    supabase_project_ref = "abcdefghijklmnopqrst"
    resend_api_key       = "re_test_123"
    resend_from          = "updates@example.test"
  }
  expect_failures = [supabase_settings.auth]
}

run "flag_on_without_key_fails" {
  command = plan
  variables {
    enable_account_sync  = true
    supabase_project_ref = "abcdefghijklmnopqrst"
    resend_from          = "TapLens <updates@example.test>"
  }
  expect_failures = [supabase_settings.auth]
}
