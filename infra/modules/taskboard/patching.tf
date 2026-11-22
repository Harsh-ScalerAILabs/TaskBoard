# Weekly OS security patching through SSM, rebooting only when a patch needs it.
resource "aws_ssm_maintenance_window" "patch" {
  count                      = var.enable_patch_window ? 1 : 0
  name                       = "${local.name}-patch"
  schedule                   = var.patch_schedule
  duration                   = 2
  cutoff                     = 1
  allow_unassociated_targets = false
}

resource "aws_ssm_maintenance_window_target" "server" {
  count         = var.enable_patch_window ? 1 : 0
  window_id     = aws_ssm_maintenance_window.patch[0].id
  resource_type = "INSTANCE"
  targets {
    key    = "InstanceIds"
    values = [aws_instance.server.id]
  }
}

resource "aws_ssm_maintenance_window_task" "patch" {
  count           = var.enable_patch_window ? 1 : 0
  window_id       = aws_ssm_maintenance_window.patch[0].id
  task_type       = "RUN_COMMAND"
  task_arn        = "AWS-RunPatchBaseline"
  max_concurrency = "1"
  max_errors      = "0"
  targets {
    key    = "WindowTargetIds"
    values = [aws_ssm_maintenance_window_target.server[0].id]
  }
  task_invocation_parameters {
    run_command_parameters {
      parameter {
        name   = "Operation"
        values = ["Install"]
      }
      parameter {
        name   = "RebootOption"
        values = ["RebootIfNeeded"]
      }
    }
  }
}
