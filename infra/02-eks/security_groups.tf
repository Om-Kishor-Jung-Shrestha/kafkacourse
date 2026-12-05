resource "aws_security_group" "jenkins_controller" {
  name        = "${var.project_name}-jenkins-controller"
  description = "Jenkins controller: UI + SSH from trusted CIDRs only"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_security_group" "jenkins_agent" {
  name        = "${var.project_name}-jenkins-agent"
  description = "Jenkins agent: SSH from trusted CIDRs and from the controller"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_security_group" "sonarqube" {
  name        = "${var.project_name}-sonarqube"
  description = "SonarQube: web port from the Jenkins agent only"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "controller_ssh" {
  for_each          = toset(var.allowed_ssh_cidrs)
  security_group_id = aws_security_group.jenkins_controller.id
  description       = "SSH from operator"
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  cidr_ipv4         = each.value
}

resource "aws_vpc_security_group_ingress_rule" "controller_ui" {
  for_each          = toset(local.jenkins_ui_cidrs)
  security_group_id = aws_security_group.jenkins_controller.id
  description       = "Jenkins UI from operator"
  ip_protocol       = "tcp"
  from_port         = 8080
  to_port           = 8080
  cidr_ipv4         = each.value
}

resource "aws_vpc_security_group_ingress_rule" "agent_ssh_operator" {
  for_each          = toset(var.allowed_ssh_cidrs)
  security_group_id = aws_security_group.jenkins_agent.id
  description       = "SSH from operator"
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  cidr_ipv4         = each.value
}

# Connection model: the controller SSH-connects to the agent over PRIVATE addresses (no inbound agent port, no port 50000 at all).
resource "aws_vpc_security_group_ingress_rule" "agent_ssh_controller" {
  security_group_id            = aws_security_group.jenkins_agent.id
  description                  = "SSH launch from the Jenkins controller"
  ip_protocol                  = "tcp"
  from_port                    = 22
  to_port                      = 22
  referenced_security_group_id = aws_security_group.jenkins_controller.id
}

resource "aws_vpc_security_group_ingress_rule" "sonar_from_agent" {
  security_group_id            = aws_security_group.sonarqube.id
  description                  = "SonarQube web/API from the CI agent"
  ip_protocol                  = "tcp"
  from_port                    = 9000
  to_port                      = 9000
  referenced_security_group_id = aws_security_group.jenkins_agent.id
}

resource "aws_vpc_security_group_ingress_rule" "sonar_from_world" {
  count             = var.sonarqube_ui_open_to_world ? 1 : 0
  security_group_id = aws_security_group.sonarqube.id
  description       = "SonarQube web UI open to the internet (sonarqube_ui_open_to_world)"
  ip_protocol       = "tcp"
  from_port         = 9000
  to_port           = 9000
  cidr_ipv4         = "0.0.0.0/0"
}

# Egress: package repositories, AWS APIs, Git, registries — all HTTPS/HTTP/DNS. Everything else is closed.
locals {
  egress_sgs = {
    controller = aws_security_group.jenkins_controller.id
    agent      = aws_security_group.jenkins_agent.id
    sonarqube  = aws_security_group.sonarqube.id
  }
  egress_ports = { https = 443, http = 80 }
  egress_rules = merge([
    for sg_key, sg_id in local.egress_sgs : {
      for p_key, port in local.egress_ports : "${sg_key}-${p_key}" => { sg = sg_id, port = port }
    }
  ]...)
}

resource "aws_vpc_security_group_egress_rule" "web" {
  for_each          = local.egress_rules
  security_group_id = each.value.sg
  ip_protocol       = "tcp"
  from_port         = each.value.port
  to_port           = each.value.port
  cidr_ipv4         = "0.0.0.0/0"
}

# Jenkins build e-mails: JCasC points the mailer at smtp.gmail.com:465 (SMTPS), which the generic web egress rules above do not cover.
resource "aws_vpc_security_group_egress_rule" "controller_smtps" {
  security_group_id = aws_security_group.jenkins_controller.id
  description       = "Gmail SMTPS for Jenkins build e-mails"
  ip_protocol       = "tcp"
  from_port         = 465
  to_port           = 465
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "dns_udp" {
  for_each          = local.egress_sgs
  security_group_id = each.value
  ip_protocol       = "udp"
  from_port         = 53
  to_port           = 53
  cidr_ipv4         = var.vpc_cidr
}

resource "aws_vpc_security_group_egress_rule" "dns_tcp" {
  for_each          = local.egress_sgs
  security_group_id = each.value
  ip_protocol       = "tcp"
  from_port         = 53
  to_port           = 53
  cidr_ipv4         = var.vpc_cidr
}

resource "aws_vpc_security_group_egress_rule" "controller_to_agent_ssh" {
  security_group_id            = aws_security_group.jenkins_controller.id
  ip_protocol                  = "tcp"
  from_port                    = 22
  to_port                      = 22
  referenced_security_group_id = aws_security_group.jenkins_agent.id
}

resource "aws_vpc_security_group_egress_rule" "agent_to_sonar" {
  security_group_id            = aws_security_group.jenkins_agent.id
  ip_protocol                  = "tcp"
  from_port                    = 9000
  to_port                      = 9000
  referenced_security_group_id = aws_security_group.sonarqube.id
}

# The agent talks to the EKS private API endpoint (443) — covered by the https egress rule above; the cluster SG must accept it:
resource "aws_vpc_security_group_ingress_rule" "eks_api_from_agent" {
  security_group_id            = module.eks.cluster_security_group_id
  description                  = "kubectl from the Jenkins agent"
  ip_protocol                  = "tcp"
  from_port                    = 443
  to_port                      = 443
  referenced_security_group_id = aws_security_group.jenkins_agent.id
}

# Prometheus (running in the cluster) scrapes the Jenkins controller's /prometheus endpoint over the private network.
resource "aws_vpc_security_group_ingress_rule" "controller_metrics_from_eks" {
  security_group_id            = aws_security_group.jenkins_controller.id
  description                  = "Prometheus in EKS -> Jenkins metrics"
  ip_protocol                  = "tcp"
  from_port                    = 8080
  to_port                      = 8080
  referenced_security_group_id = module.eks.node_security_group_id
}
