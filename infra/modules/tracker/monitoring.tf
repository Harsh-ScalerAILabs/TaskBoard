# Container logs, plus alarms for the server and database sent to an SNS topic
# (with an optional email subscription).
resource "aws_cloudwatch_log_group" "containers" {
  name              = "/weekly-tracker/${var.environment}/containers"
  retention_in_days = var.container_log_retention_days
}

resource "aws_sns_topic" "alerts" {
  name = "${local.name}-alerts"
}

resource "aws_sns_topic_subscription" "alerts" {
  count     = var.alarm_email == null ? 0 : 1
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

resource "aws_sns_topic_policy" "alerts" {
  arn = aws_sns_topic.alerts.arn
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Principal = { Service = "cloudwatch.amazonaws.com" }
      Action = "sns:Publish", Resource = aws_sns_topic.alerts.arn
      Condition = {
        StringEquals = { "aws:SourceAccount" = var.aws_account_id }
        ArnLike      = { "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:cloudwatch:${var.aws_region}:${var.aws_account_id}:alarm:${local.name}-*" }
      }
    }]
  })
}

locals {
  alarm_topics = [aws_sns_topic.alerts.arn]
  database_alarms = {
    cpu         = { metric = "CPUUtilization", threshold = 80, comparison = "GreaterThanThreshold", statistic = "Average" }
    storage     = { metric = "FreeStorageSpace", threshold = 2147483648, comparison = "LessThanThreshold", statistic = "Minimum" }
    connections = { metric = "DatabaseConnections", threshold = 60, comparison = "GreaterThanThreshold", statistic = "Maximum" }
  }
}

resource "aws_cloudwatch_metric_alarm" "instance_status" {
  alarm_name          = "${local.name}-instance-status"
  alarm_description   = "EC2 instance or system status check failed."
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed"
  dimensions          = { InstanceId = aws_instance.server.id }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  alarm_actions       = local.alarm_topics
  ok_actions          = local.alarm_topics
  depends_on          = [aws_sns_topic_policy.alerts]
}

resource "aws_cloudwatch_metric_alarm" "server_memory" {
  alarm_name          = "${local.name}-server-memory"
  alarm_description   = "Server memory above 90% for 10 minutes."
  namespace           = "CWAgent"
  metric_name         = "mem_used_percent"
  dimensions          = { InstanceId = aws_instance.server.id }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 90
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "missing"
  alarm_actions       = local.alarm_topics
  ok_actions          = local.alarm_topics
  depends_on          = [aws_sns_topic_policy.alerts]
}

resource "aws_cloudwatch_metric_alarm" "database" {
  for_each            = local.database_alarms
  alarm_name          = "${local.name}-database-${each.key}"
  alarm_description   = "RDS ${each.value.metric} crossed its threshold."
  namespace           = "AWS/RDS"
  metric_name         = each.value.metric
  dimensions          = { DBInstanceIdentifier = aws_db_instance.database.identifier }
  statistic           = each.value.statistic
  period              = 300
  evaluation_periods  = 2
  threshold           = each.value.threshold
  comparison_operator = each.value.comparison
  alarm_actions       = local.alarm_topics
  ok_actions          = local.alarm_topics
  depends_on          = [aws_sns_topic_policy.alerts]
}
