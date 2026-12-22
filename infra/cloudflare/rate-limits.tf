resource "cloudflare_ruleset" "api_rate_limits" {
  zone_id     = var.cloudflare_zone_id
  name        = "Tattoo Ceylon API rate limits"
  description = "Edge rate limits for public and admin API routes."
  kind        = "zone"
  phase       = "http_ratelimit"

  rules = [
    {
      ref         = "tattoo_ceylon_admin_upload_rate_limit"
      description = "Limit admin image upload requests by client IP."
      expression  = "http.host eq \"${var.api_hostname}\" and http.request.method eq \"POST\" and http.request.uri.path eq \"/api/admin/upload\""
      action      = "block"
      ratelimit = {
        characteristics     = ["cf.colo.id", "ip.src"]
        period              = 60
        requests_per_period = 20
        mitigation_timeout  = 60
      }
    },
    {
      ref         = "tattoo_ceylon_admin_api_rate_limit"
      description = "Limit all admin API requests by client IP."
      expression  = "http.host eq \"${var.api_hostname}\" and http.request.uri.path matches \"^/api/admin/\""
      action      = "block"
      ratelimit = {
        characteristics     = ["cf.colo.id", "ip.src"]
        period              = 60
        requests_per_period = 90
        mitigation_timeout  = 120
      }
    },
    {
      ref         = "tattoo_ceylon_public_api_rate_limit"
      description = "Limit public gallery API requests by client IP."
      expression  = "http.host eq \"${var.api_hostname}\" and http.request.uri.path matches \"^/api/(gallery|gallery-image)$\""
      action      = "block"
      ratelimit = {
        characteristics     = ["cf.colo.id", "ip.src"]
        period              = 60
        requests_per_period = 180
        mitigation_timeout  = 60
      }
    }
  ]
}
