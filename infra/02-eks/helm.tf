# Cluster add-ons installed by Terraform (Helm). Order: LBC (needed to create the NLB) -> Kong; Dapr; Argo CD.
# Everything the APPLICATION needs (databases, observability, the app itself) is deployed by Argo CD from Git, not here.

resource "helm_release" "aws_load_balancer_controller" {
  name       = "aws-load-balancer-controller"
  namespace  = "kube-system"
  repository = "https://aws.github.io/eks-charts"
  chart      = "aws-load-balancer-controller"
  version    = var.lbc_chart_version
  wait       = true
  timeout    = 600

  set {
    name  = "clusterName"
    value = module.eks.cluster_name
  }
  set {
    name  = "region"
    value = var.aws_region
  }
  set {
    name  = "vpcId"
    value = module.vpc.vpc_id
  }
  set {
    name  = "serviceAccount.name"
    value = "aws-load-balancer-controller"
  }
  set {
    name  = "serviceAccount.annotations.eks\\.amazonaws\\.com/role-arn"
    value = module.lbc_irsa.iam_role_arn
  }
  set {
    name  = "replicaCount"
    value = "1"
  }

  depends_on = [module.eks]
}

resource "helm_release" "kong" {
  name             = "kong"
  namespace        = "kong"
  create_namespace = true
  repository       = "https://charts.konghq.com"
  chart            = "ingress"
  version          = var.kong_chart_version
  wait             = true
  timeout          = 900

  values = [yamlencode({
    controller = {
      ingressController = {
        ingressClass = "kong"
      }
    }
    gateway = {
      proxy = {
        type = "LoadBalancer"
        annotations = {
          "service.beta.kubernetes.io/aws-load-balancer-type"            = "external"
          "service.beta.kubernetes.io/aws-load-balancer-nlb-target-type" = "ip"
          "service.beta.kubernetes.io/aws-load-balancer-scheme"          = "internet-facing"
        }
        # CloudFront speaks plain HTTP to the NLB (see docs/decisions.md); the TLS listener is not exposed publicly.
        http = { enabled = true, servicePort = 80 }
        tls  = { enabled = false }
      }
      env = {
        # Trust X-Forwarded-* from CloudFront/NLB so Kong (and the backend behind it) see the real client address.
        trusted_ips                = "0.0.0.0/0,::/0"
        real_ip_header             = "X-Forwarded-For"
        real_ip_recursive          = "on"
        headers                    = "off"
        nginx_proxy_real_ip_header = "X-Forwarded-For"
      }
      resources = {
        requests = { cpu = "100m", memory = "256Mi" }
        limits   = { cpu = "500m", memory = "512Mi" }
      }
    }
  })]

  depends_on = [helm_release.aws_load_balancer_controller]
}

resource "helm_release" "dapr" {
  name             = "dapr"
  namespace        = "dapr-system"
  create_namespace = true
  repository       = "https://dapr.github.io/helm-charts/"
  chart            = "dapr"
  version          = var.dapr_chart_version
  wait             = true
  timeout          = 600

  set {
    name  = "global.ha.enabled"
    value = "false" # single replica per control-plane service: the practice cluster is small
  }

  depends_on = [module.eks, kubernetes_storage_class_v1.gp3]
}

# Dapr dashboard UI: exposed at https://dapr.ops.<domain> by k8s/observability/base/ops-ingress.yaml.
resource "helm_release" "dapr_dashboard" {
  name       = "dapr-dashboard"
  namespace  = "dapr-system"
  repository = "https://dapr.github.io/helm-charts/"
  chart      = "dapr-dashboard"
  version    = var.dapr_dashboard_chart_version
  wait       = true
  timeout    = 600

  depends_on = [helm_release.dapr]
}

resource "helm_release" "argocd" {
  name             = "argocd"
  namespace        = "argocd"
  create_namespace = true
  repository       = "https://argoproj.github.io/argo-helm"
  chart            = "argo-cd"
  version          = var.argocd_chart_version
  wait             = true
  timeout          = 900

  values = [yamlencode({
    global = {
      domain = "argocd.ops.${local.domain_name}"
    }
    configs = {
      params = {
        "server.insecure" = true # TLS ends at CloudFront; Kong talks plain HTTP to the server
      }
    }
    dex            = { enabled = false }
    notifications  = { enabled = false }
    applicationSet = { enabled = false }
    controller     = { resources = { requests = { cpu = "100m", memory = "256Mi" }, limits = { cpu = "500m", memory = "512Mi" } } }
    server         = { resources = { requests = { cpu = "50m", memory = "128Mi" }, limits = { cpu = "300m", memory = "256Mi" } } }
    repoServer     = { resources = { requests = { cpu = "50m", memory = "128Mi" }, limits = { cpu = "300m", memory = "384Mi" } } }
    redis          = { resources = { requests = { cpu = "25m", memory = "32Mi" }, limits = { cpu = "100m", memory = "128Mi" } } }
  })]

  depends_on = [module.eks]
}

# NLB hostname: the Service gets its address a moment after the release is "ready". Wait, then read it.
resource "time_sleep" "wait_for_nlb" {
  create_duration = "90s"
  depends_on      = [helm_release.kong]
}

data "kubernetes_service" "kong_proxy" {
  metadata {
    name      = var.kong_proxy_service_name
    namespace = "kong"
  }
  depends_on = [time_sleep.wait_for_nlb]
}
