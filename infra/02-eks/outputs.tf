locals {
  controller_ip = data.terraform_remote_state.edge.outputs.jenkins_controller_public_ip
  agent_ip      = data.terraform_remote_state.edge.outputs.jenkins_agent_public_ip
  sonar_public  = one(aws_eip.sonarqube[*].public_ip)
}

output "cluster_name" {
  value = module.eks.cluster_name
}

output "aws_region" {
  value = var.aws_region
}

output "kubeconfig_command" {
  description = "Run this once on your machine to get kubectl access."
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

output "kong_nlb_hostname" {
  description = "Internet-facing NLB in front of Kong."
  value       = try(data.kubernetes_service.kong_proxy.status[0].load_balancer[0].ingress[0].hostname, "pending — run terraform apply again")
}

output "origin_record_fqdn" {
  value = aws_route53_record.origin.fqdn
}

output "ecr_registry" {
  description = "Use as ECR_REGISTRY for scripts/argocd/set-domain.sh and the pipeline."
  value       = local.ecr_registry
}

output "ecr_repository_urls" {
  value = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}

output "jenkins_controller" {
  description = "RESTRICTED endpoints (only your allowed CIDRs reach them)."
  value = {
    public_ip  = local.controller_ip
    private_ip = aws_instance.jenkins_controller.private_ip
    ui_url     = "http://${local.controller_ip}:8080"
    ssh        = "ssh -i <your .pem> ubuntu@${local.controller_ip}"
    instance   = aws_instance.jenkins_controller.id
  }
}

output "jenkins_private_ip" {
  description = "Use as JENKINS_PRIVATE_IP for scripts/argocd/set-domain.sh (Prometheus scrapes Jenkins there)."
  value       = aws_instance.jenkins_controller.private_ip
}

output "jenkins_agent" {
  value = {
    public_ip  = local.agent_ip
    private_ip = aws_instance.jenkins_agent.private_ip
    ssh        = "ssh -i <your .pem> ubuntu@${local.agent_ip}"
    instance   = aws_instance.jenkins_agent.id
  }
}

output "sonarqube" {
  description = "Private host: reach the UI through an SSH tunnel via the Jenkins agent."
  value = {
    private_ip = aws_instance.sonarqube.private_ip
    public_ip  = local.sonar_public
    url        = local.sonar_public != null ? "http://${local.sonar_public}:9000 (open to the internet)" : "http://${aws_instance.sonarqube.private_ip}:9000 (private)"
    tunnel     = "ssh -i <your .pem> -L 9000:${aws_instance.sonarqube.private_ip}:9000 ubuntu@${local.agent_ip}   # then open http://localhost:9000"
    instance   = aws_instance.sonarqube.id
  }
}

output "ssh_key_pair" {
  value = data.aws_key_pair.this.key_name
}

output "retrieve_generated_passwords" {
  description = "Generated at first boot, stored in SSM Parameter Store (SecureString). Run on your machine."
  value = {
    jenkins_admin  = "aws ssm get-parameter --region ${var.aws_region} --with-decryption --name ${local.ssm_prefix}/jenkins/admin-password --query Parameter.Value --output text"
    sonar_admin    = "aws ssm get-parameter --region ${var.aws_region} --with-decryption --name ${local.ssm_prefix}/sonarqube/admin-password --query Parameter.Value --output text"
    argocd_initial = "kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d"
  }
}

output "argocd" {
  value = {
    url      = "https://argocd.ops.${local.domain_name}"
    username = "admin"
  }
}

output "ops_ui_urls" {
  description = "Browser UIs (operator IPs only; login: scripts/k8s/show-ops-credentials.sh)."
  value = {
    grafana        = "https://grafana.ops.${local.domain_name}"
    prometheus     = "https://prometheus.ops.${local.domain_name}"
    kafka_ui       = "https://kafka-ui.ops.${local.domain_name}"
    redis_insight  = "https://redis-insight.ops.${local.domain_name}"
    adminer        = "https://adminer.ops.${local.domain_name}"
    alloy          = "https://alloy.ops.${local.domain_name}"
    dapr_dashboard = "https://dapr.ops.${local.domain_name}"
    argocd         = "https://argocd.ops.${local.domain_name}"
  }
}

output "app_urls" {
  value = {
    app = "https://app.${local.domain_name}"
    api = "https://api.${local.domain_name}"
    cdn = "https://cdn.${local.domain_name}"
  }
}

output "elastic_ips_from_layer_01" {
  value = {
    controller_allocation_id = data.terraform_remote_state.edge.outputs.jenkins_controller_eip_id
    agent_allocation_id      = data.terraform_remote_state.edge.outputs.jenkins_agent_eip_id
  }
}

output "network" {
  value = {
    vpc_id          = module.vpc.vpc_id
    public_subnets  = module.vpc.public_subnets
    private_subnets = module.vpc.private_subnets
    azs             = local.azs
  }
}

output "next_steps" {
  value = <<-EOT
    1. aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}
    2. DOMAIN_NAME=${local.domain_name} JENKINS_PRIVATE_IP=${aws_instance.jenkins_controller.private_ip} ECR_REGISTRY=${local.ecr_registry} GIT_REPO_URL=${var.git_repo_url} scripts/argocd/set-domain.sh  -> commit + push
    3. scripts/argocd/bootstrap.sh   (platform, observability, app via Argo CD)
    4. AWS_REGION=${var.aws_region} scripts/k8s/sync-secrets.sh   (AWS secret ${var.aws_secret_name} -> cluster)
    5. Open Jenkins (${local.controller_ip}:8080), add credential `git-credentials`, run the multibranch scan.
    6. scripts/k8s/show-ops-credentials.sh  -> logins for Grafana, Kafka UI, RedisInsight ...
  EOT
}
