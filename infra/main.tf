locals {
  www = "www.${var.domain}"
}

data "cloudflare_zone" "site" {
  filter = {
    name = var.domain
  }
}

# ── Landing page hosting ───────────────────────────────────────────────────────────────────────
# Direct-upload project: CI (GitHub Actions) is the only deployer, so builds stay reproducible
# and every deploy passes the same gates as the code.
resource "cloudflare_pages_project" "web" {
  account_id        = var.cloudflare_account_id
  name              = var.pages_project_name
  production_branch = var.production_branch
}

resource "cloudflare_pages_domain" "apex" {
  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = var.domain
}

resource "cloudflare_pages_domain" "www" {
  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = local.www
}

resource "cloudflare_dns_record" "apex" {
  zone_id = data.cloudflare_zone.site.zone_id
  name    = var.domain
  type    = "CNAME"
  content = cloudflare_pages_project.web.subdomain
  proxied = true
  ttl     = 1
  comment = "Managed by OpenTofu — landing page (Cloudflare Pages)"
}

resource "cloudflare_dns_record" "www" {
  zone_id = data.cloudflare_zone.site.zone_id
  name    = local.www
  type    = "CNAME"
  content = cloudflare_pages_project.web.subdomain
  proxied = true
  ttl     = 1
  comment = "Managed by OpenTofu — redirected to apex"
}

# Canonical host: www → apex (301), preserving path and query.
resource "cloudflare_ruleset" "redirects" {
  zone_id = data.cloudflare_zone.site.zone_id
  name    = "canonical-host"
  kind    = "zone"
  phase   = "http_request_dynamic_redirect"

  rules = [{
    description = "www to apex"
    expression  = "(http.host eq \"${local.www}\")"
    action      = "redirect"
    action_parameters = {
      from_value = {
        status_code           = 301
        preserve_query_string = true
        target_url = {
          expression = "concat(\"https://${var.domain}\", http.request.uri.path)"
        }
      }
    }
  }]
}

# ── Zone hardening ─────────────────────────────────────────────────────────────────────────────
resource "cloudflare_zone_setting" "always_use_https" {
  zone_id    = data.cloudflare_zone.site.zone_id
  setting_id = "always_use_https"
  value      = "on"
}

resource "cloudflare_zone_setting" "min_tls_version" {
  zone_id    = data.cloudflare_zone.site.zone_id
  setting_id = "min_tls_version"
  value      = "1.2"
}

resource "cloudflare_zone_setting" "ssl" {
  zone_id    = data.cloudflare_zone.site.zone_id
  setting_id = "ssl"
  value      = "strict"
}

# ── E-mail (Resend) ────────────────────────────────────────────────────────────────────────────
resource "cloudflare_dns_record" "email" {
  for_each = { for r in var.email_dns_records : "${r.type}:${r.name}" => r }

  zone_id  = data.cloudflare_zone.site.zone_id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  priority = each.value.priority
  proxied  = false
  ttl      = 1
  comment  = "Managed by OpenTofu — transactional/marketing e-mail"
}

resource "cloudflare_dns_record" "dmarc" {
  zone_id = data.cloudflare_zone.site.zone_id
  name    = "_dmarc.${var.domain}"
  type    = "TXT"
  content = "\"${var.dmarc_policy}\""
  ttl     = 1
  comment = "Managed by OpenTofu — DMARC"
}

# ── Backend (Supabase, EU region) ──────────────────────────────────────────────────────────────
resource "supabase_project" "backend" {
  count = var.enable_supabase ? 1 : 0

  organization_id   = var.supabase_organization_id
  name              = "taplens"
  database_password = var.supabase_db_password
  region            = var.supabase_region

  lifecycle {
    ignore_changes  = [database_password]
    prevent_destroy = true
  }
}
