# Persistent public IPs for the Jenkins controller and agent. Layer 02-eks associates them with the instances; destroying layer 02
# only disassociates them. AWS charges for every public IPv4 address, in use or idle — see README.
resource "aws_eip" "jenkins_controller" {
  domain = "vpc"
  tags   = { Name = "${var.project_name}-jenkins-controller" }
}

resource "aws_eip" "jenkins_agent" {
  domain = "vpc"
  tags   = { Name = "${var.project_name}-jenkins-agent" }
}
