# App configuration (database URLs, Google OAuth, Slack). Values are filled in out of band
# (see infra/README.md); Terraform never reads or stores them.
resource "aws_secretsmanager_secret" "app" {
  name                    = local.secret_name
  description             = "Weekly Tracker ${var.environment} app configuration; values managed outside Terraform"
  recovery_window_in_days = 30
  kms_key_id              = var.secret_kms_key_arn
  lifecycle {
    prevent_destroy = true
  }
}
