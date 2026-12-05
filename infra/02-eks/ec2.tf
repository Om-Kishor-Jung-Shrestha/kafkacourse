# Ubuntu 24.04 LTS (Canonical's public SSM parameter always points at the current image for this region).
data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

locals {
  ami_id = data.aws_ssm_parameter.ubuntu.value
}

# ---------------- Jenkins AGENT (created first: the controller needs its private IP) ----------------
resource "aws_instance" "jenkins_agent" {
  ami                    = local.ami_id
  instance_type          = var.jenkins_agent_instance_type
  subnet_id              = module.vpc.public_subnets[0]
  key_name               = data.aws_key_pair.this.key_name
  vpc_security_group_ids = [aws_security_group.jenkins_agent.id]
  iam_instance_profile   = aws_iam_instance_profile.jenkins_agent.name

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 2          # containers on the host (docker builds) may need the role too
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = var.jenkins_agent_root_volume_gib
    encrypted   = true
  }

  user_data_base64            = base64gzip(templatefile("${path.module}/userdata/agent.sh.tftpl", { region = var.aws_region, ssm_prefix = local.ssm_prefix, swap_gib = var.agent_swap_gib }))
  user_data_replace_on_change = false # editing the script must not replace a working build host; re-run it manually if needed

  tags = { Name = "${var.project_name}-jenkins-agent", Role = "jenkins-agent" }
}

resource "aws_eip_association" "agent" {
  instance_id   = aws_instance.jenkins_agent.id
  allocation_id = data.terraform_remote_state.edge.outputs.jenkins_agent_eip_id
}

# ---------------- SonarQube (private subnet, persistent data volume) ----------------
resource "aws_instance" "sonarqube" {
  ami                    = local.ami_id
  instance_type          = var.sonarqube_instance_type
  subnet_id              = var.sonarqube_ui_open_to_world ? module.vpc.public_subnets[0] : module.vpc.private_subnets[0]
  key_name               = data.aws_key_pair.this.key_name
  vpc_security_group_ids = [aws_security_group.sonarqube.id]
  iam_instance_profile   = aws_iam_instance_profile.sonarqube.name

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = 20
    encrypted   = true
  }

  user_data_base64 = base64gzip(templatefile("${path.module}/userdata/sonarqube.sh.tftpl", {
    region       = var.aws_region
    ssm_prefix   = local.ssm_prefix
    image_tag    = var.sonarqube_image_tag
    data_vol_id  = replace(aws_ebs_volume.sonarqube_data.id, "-", "")
    project_name = var.project_name
  }))
  user_data_replace_on_change = false

  tags = { Name = "${var.project_name}-sonarqube", Role = "sonarqube" }
}

# Only when the UI is opened to the internet: a fixed public address (this layer owns it; the two Jenkins EIPs come from layer 01).
resource "aws_eip" "sonarqube" {
  count  = var.sonarqube_ui_open_to_world ? 1 : 0
  domain = "vpc"
  tags   = { Name = "${var.project_name}-sonarqube" }
}

resource "aws_eip_association" "sonarqube" {
  count         = var.sonarqube_ui_open_to_world ? 1 : 0
  instance_id   = aws_instance.sonarqube.id
  allocation_id = aws_eip.sonarqube[0].id
}

resource "aws_ebs_volume" "sonarqube_data" {
  availability_zone = module.vpc.azs[0]
  size              = var.sonarqube_volume_gib
  type              = "gp3"
  encrypted         = true
  tags              = { Name = "${var.project_name}-sonarqube-data" }
}

# Attached AFTER the instance exists (an attachment needs the instance id); the boot script waits for the device to appear.
resource "aws_volume_attachment" "sonarqube_data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.sonarqube_data.id
  instance_id = aws_instance.sonarqube.id
}

# ---------------- Jenkins CONTROLLER ----------------
resource "aws_ebs_volume" "jenkins_home" {
  availability_zone = module.vpc.azs[0]
  size              = var.jenkins_home_volume_gib
  type              = "gp3"
  encrypted         = true
  tags              = { Name = "${var.project_name}-jenkins-home" }
}

resource "aws_instance" "jenkins_controller" {
  ami                    = local.ami_id
  instance_type          = var.jenkins_controller_instance_type
  subnet_id              = module.vpc.public_subnets[0]
  key_name               = data.aws_key_pair.this.key_name
  vpc_security_group_ids = [aws_security_group.jenkins_controller.id]
  iam_instance_profile   = aws_iam_instance_profile.jenkins_controller.name

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = var.jenkins_controller_root_volume_gib
    encrypted   = true
  }

  user_data_base64 = base64gzip(templatefile("${path.module}/userdata/controller.sh.tftpl", {
    region           = var.aws_region
    ssm_prefix       = local.ssm_prefix
    home_vol_id      = replace(aws_ebs_volume.jenkins_home.id, "-", "")
    agent_private_ip = aws_instance.jenkins_agent.private_ip
    public_ip        = data.terraform_remote_state.edge.outputs.jenkins_controller_public_ip
    sonar_url        = "http://${aws_instance.sonarqube.private_ip}:9000"
    git_repo_url     = var.git_repo_url
    ecr_registry     = local.ecr_registry
    cluster_name     = var.cluster_name
    domain_name      = local.domain_name
    plugins_txt      = file("${path.module}/../../jenkins/plugins.txt")
    casc_yaml        = file("${path.module}/../../jenkins/casc/jenkins.yaml")
  }))
  user_data_replace_on_change = false

  tags = { Name = "${var.project_name}-jenkins-controller", Role = "jenkins-controller" }
}

resource "aws_volume_attachment" "jenkins_home" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.jenkins_home.id
  instance_id = aws_instance.jenkins_controller.id
}

resource "aws_eip_association" "controller" {
  instance_id   = aws_instance.jenkins_controller.id
  allocation_id = data.terraform_remote_state.edge.outputs.jenkins_controller_eip_id
}
