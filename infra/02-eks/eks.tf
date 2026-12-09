module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.37"

  cluster_name    = var.cluster_name
  cluster_version = var.kubernetes_version

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets # worker nodes never in public subnets

  cluster_endpoint_public_access       = true
  cluster_endpoint_public_access_cidrs = local.eks_public_cidrs
  cluster_endpoint_private_access      = true # the Jenkins agent (inside the VPC) uses this path

  enable_irsa = true # OIDC provider for IAM roles for service accounts

  authentication_mode                      = "API_AND_CONFIG_MAP"
  enable_cluster_creator_admin_permissions = true

  access_entries = merge(
    {
      # CI agent: edit rights ONLY inside the app namespaces + read-only everywhere else (to watch Argo CD / rollouts). Not cluster-admin.
      jenkins_agent = {
        principal_arn = aws_iam_role.jenkins_agent.arn
        policy_associations = {
          edit = {
            policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSEditPolicy"
            access_scope = { type = "namespace", namespaces = ["multihub-dev", "multihub-test"] }
          }
          view = {
            policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSViewPolicy"
            access_scope = { type = "cluster" }
          }
        }
      }
    },
    {
      for i, arn in var.operator_principal_arns : "operator_${i}" => {
        principal_arn = arn
        policy_associations = {
          admin = {
            policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
            access_scope = { type = "cluster" }
          }
        }
      }
    }
  )

  # The EKS control plane must reach the Dapr sidecar-injector webhook (pod port 4000); the module's default node rules do not open it.
  node_security_group_additional_rules = {
    ingress_cluster_4000_dapr_injector = {
      description                   = "Control plane to Dapr sidecar injector webhook"
      protocol                      = "tcp"
      from_port                     = 4000
      to_port                       = 4000
      type                          = "ingress"
      source_cluster_security_group = true
    }
  }

  cluster_addons = {
    coredns    = { most_recent = true }
    kube-proxy = { most_recent = true }
    vpc-cni    = { most_recent = true }
    aws-ebs-csi-driver = {
      most_recent              = true
      service_account_role_arn = module.ebs_csi_irsa.iam_role_arn
    }
  }

  eks_managed_node_group_defaults = {
    ami_type = "AL2023_x86_64_STANDARD"
    block_device_mappings = {
      xvda = {
        device_name = "/dev/xvda"
        ebs = {
          volume_size           = var.node_disk_gib
          volume_type           = "gp3"
          encrypted             = true
          delete_on_termination = true
        }
      }
    }
  }

  eks_managed_node_groups = {
    # Stateful services + observability. ONE node = deliberate single point of failure (practice cluster).
    "infra-data" = {
      # ONE zone only (the first private subnet = ap-southeast-2a): the Kafka/Postgres/Redis EBS volumes live in one zone, and a node
      # in the other zone can never mount them (pods stay Pending: "didn't match PersistentVolume's node affinity").
      subnet_ids     = [module.vpc.private_subnets[0]]
      instance_types = [var.infra_node_instance_type]
      desired_size   = var.infra_node_scaling.desired
      min_size       = var.infra_node_scaling.min
      max_size       = var.infra_node_scaling.max
      labels         = { workload = "infra-data" }
      taints = {
        infra_data = { key = "workload", value = "infra-data", effect = "NO_SCHEDULE" }
      }
    }
    # Frontend, backend, Dapr sidecars, test jobs.
    "application" = {
      instance_types = [var.application_node_instance_type]
      desired_size   = var.application_node_scaling.desired
      min_size       = var.application_node_scaling.min
      max_size       = var.application_node_scaling.max
      labels         = { workload = "application" }
    }
  }
}

module "ebs_csi_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.52"

  role_name             = "${var.cluster_name}-ebs-csi"
  attach_ebs_csi_policy = true
  oidc_providers = {
    main = {
      provider_arn               = module.eks.oidc_provider_arn
      namespace_service_accounts = ["kube-system:ebs-csi-controller-sa"]
    }
  }
}

module "lbc_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.52"

  role_name                              = "${var.cluster_name}-aws-load-balancer-controller"
  attach_load_balancer_controller_policy = true
  oidc_providers = {
    main = {
      provider_arn               = module.eks.oidc_provider_arn
      namespace_service_accounts = ["kube-system:aws-load-balancer-controller"]
    }
  }
}
