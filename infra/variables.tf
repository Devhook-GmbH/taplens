variable "state_encryption_passphrase" {
  description = "Passphrase for OpenTofu state/plan encryption (>= 16 chars). GitHub Secret TOFU_STATE_PASSPHRASE."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.state_encryption_passphrase) >= 16
    error_message = "The state encryption passphrase must be at least 16 characters."
  }
}

variable "cloudflare_account_id" {
  description = "Cloudflare account id (GitHub Variable CLOUDFLARE_ACCOUNT_ID)."
  type        = string
}

variable "domain" {
  description = "Apex domain of the landing page, already added as a Cloudflare zone (GitHub Variable SITE_DOMAIN)."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.domain))
    error_message = "domain must be a bare hostname, e.g. example.com (no scheme, no path)."
  }
}

variable "pages_project_name" {
  description = "Cloudflare Pages project name (GitHub Variable CF_PAGES_PROJECT)."
  type        = string
}

variable "production_branch" {
  description = "Git branch that maps to the Pages production environment."
  type        = string
  default     = "main"
}

variable "email_dns_records" {
  description = "DNS records required by the e-mail provider (Resend: SPF, DKIM, MX for bounces). Supplied as JSON via TF_VAR_email_dns_records."
  type = list(object({
    name     = string
    type     = string
    content  = string
    priority = optional(number)
  }))
  default = []

  validation {
    condition     = alltrue([for r in var.email_dns_records : contains(["TXT", "MX", "CNAME"], r.type)])
    error_message = "Only TXT, MX and CNAME records are allowed for e-mail configuration."
  }
}

variable "dmarc_policy" {
  description = "DMARC record value for the apex domain."
  type        = string
  default     = "v=DMARC1; p=quarantine; adkim=s; aspf=s"
}

variable "enable_supabase" {
  description = "Provision the Supabase project (auth, Pro sync, telemetry)."
  type        = bool
  default     = false
}

variable "supabase_organization_id" {
  description = "Supabase organization slug (GitHub Variable SUPABASE_ORG_ID)."
  type        = string
  default     = ""
}

variable "supabase_region" {
  description = "Supabase region; EU by default for GDPR data residency."
  type        = string
  default     = "eu-central-1"
}

variable "supabase_db_password" {
  description = "Postgres password for the Supabase project (GitHub Secret SUPABASE_DB_PASSWORD)."
  type        = string
  sensitive   = true
  default     = ""
}
