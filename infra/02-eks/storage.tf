# Default StorageClass (gp3 via the EBS CSI driver). EKS 1.35 ships only the legacy `gp2` class and it is NOT the default, so a
# PersistentVolumeClaim without a class (Dapr's scheduler StatefulSet) stays Pending forever. Terraform owns this class; it is
# no longer in k8s/platform (Argo CD) so the two cannot fight over it.
resource "kubernetes_storage_class_v1" "gp3" {
  metadata {
    name = "gp3"
    annotations = {
      "storageclass.kubernetes.io/is-default-class" = "true"
    }
  }
  storage_provisioner    = "ebs.csi.aws.com"
  reclaim_policy         = "Delete"
  volume_binding_mode    = "WaitForFirstConsumer"
  allow_volume_expansion = true
  parameters = {
    type      = "gp3"
    encrypted = "true"
    fsType    = "ext4"
  }

  depends_on = [module.eks]
}
