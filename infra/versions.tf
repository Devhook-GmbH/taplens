terraform {
  required_version = ">= 1.10.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
    supabase = {
      source  = "supabase/supabase"
      version = "~> 1.12"
    }
  }

  # Remote state on Cloudflare R2 (S3-compatible). Partial configuration: bucket, key and endpoint
  # are injected at `tofu init -backend-config=...` time from GitHub Variables (see README.md).
  backend "s3" {
    region                      = "auto"
    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }

  # OpenTofu client-side state & plan encryption: the bucket only ever stores ciphertext.
  # The passphrase comes from a GitHub Secret via TF_VAR_state_encryption_passphrase.
  encryption {
    key_provider "pbkdf2" "state" {
      passphrase = var.state_encryption_passphrase
    }
    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }
    state {
      method   = method.aes_gcm.state
      enforced = true
    }
    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

provider "cloudflare" {
  # Reads CLOUDFLARE_API_TOKEN from the environment.
}

provider "supabase" {
  # Reads SUPABASE_ACCESS_TOKEN from the environment.
}
