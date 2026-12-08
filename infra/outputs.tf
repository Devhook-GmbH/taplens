output "pages_project_name" {
  description = "Cloudflare Pages project used by the deploy workflow."
  value       = cloudflare_pages_project.web.name
}

output "pages_subdomain" {
  description = "Default *.pages.dev hostname (preview/fallback)."
  value       = cloudflare_pages_project.web.subdomain
}

output "supabase_project_ref" {
  description = "Supabase project ref (set it as GitHub Variable SUPABASE_PROJECT_REF)."
  value       = try(supabase_project.backend[0].id, null)
}
