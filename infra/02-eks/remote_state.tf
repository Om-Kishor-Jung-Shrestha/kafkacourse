# Layer 01 outputs (hosted zone, domain, Elastic IP allocations, assets bucket). Never copy these IDs by hand.
data "terraform_remote_state" "edge" {
  backend = "s3"
  config = {
    bucket = var.edge_state_bucket
    key    = var.edge_state_key
    region = var.edge_state_region
  }
}

data "aws_key_pair" "this" {
  key_name = var.key_pair_name
}
