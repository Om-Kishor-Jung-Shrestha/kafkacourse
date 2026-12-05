# Temporary origin name CloudFront connects to. Belongs to THIS (ephemeral) layer: removed on destroy; the zone stays in layer 01.
resource "aws_route53_record" "origin" {
  zone_id = local.zone_id
  name    = local.origin_fqdn
  type    = "CNAME"
  ttl     = var.origin_record_ttl
  records = [data.kubernetes_service.kong_proxy.status[0].load_balancer[0].ingress[0].hostname]

  # Fail with a clear message instead of an index error when the NLB has no hostname yet.
  lifecycle {
    precondition {
      condition     = length(data.kubernetes_service.kong_proxy.status[0].load_balancer) > 0
      error_message = "The Kong proxy Service has no load balancer hostname yet. Wait a minute and run `terraform apply` again, and check var.kong_proxy_service_name (kubectl -n kong get svc)."
    }
  }
}
