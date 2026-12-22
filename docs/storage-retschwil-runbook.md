# Storage Retschwil Runbook

## AWS Login

Use the Codex Terraform profile:

```powershell
aws sso login --profile codex-terraform
aws sts get-caller-identity --profile codex-terraform
```

Expected account:

```text
024113141954
```

Default region:

```text
eu-central-1
```

## Dashboard Offline Or API Errors

Check the Amplify app:

```powershell
aws amplify get-app --profile codex-terraform --region eu-central-1 --app-id d26sqdhjgzo06h
```

Check the API Gateway:

```powershell
aws apigatewayv2 get-api --profile codex-terraform --region eu-central-1 --api-id onbcgvleu4
```

Check recent Lambda errors:

```powershell
aws logs tail /aws/lambda/ht3storageretschwilDashboardApi --profile codex-terraform --region eu-central-1 --since 1h
aws logs tail /aws/lambda/storageretschwilPowerIoT --profile codex-terraform --region eu-central-1 --since 1h
```

## Measurement Alerts

Core function:

```text
ht3storageretschwilAlertChecker
```

Check logs:

```powershell
aws logs tail /aws/lambda/ht3storageretschwilAlertChecker --profile codex-terraform --region eu-central-1 --since 1h
```

Config table:

```text
storageretschwilconfig
```

Measurement table:

```text
ht3storageretschwildata
```

## Flood Alerts

Core function:

```text
storageretschwilFloodWebhook
```

Check logs:

```powershell
aws logs tail /aws/lambda/storageretschwilFloodWebhook --profile codex-terraform --region eu-central-1 --since 1h
```

## Video Detection

Upload bucket:

```text
camstorageretschwil
```

Pipeline functions:

```text
videorekostorageretschwilanalysis
videorekostorageretschwilcamevents
videorekostorageretschwilgetevents
videorekostorageretschwilDashboardVideoPlayer
videorekostorageretschwilDeleteEvents
```

Check recent S3 objects:

```powershell
aws s3api list-objects-v2 --profile codex-terraform --bucket camstorageretschwil --max-items 20
```

Check Rekognition event processing logs:

```powershell
aws logs tail /aws/lambda/videorekostorageretschwilcamevents --profile codex-terraform --region eu-central-1 --since 2h
```

Camera upload server checks:

```powershell
aws ec2 describe-instance-status --profile codex-terraform --region eu-central-1 --instance-ids i-07592619da3ca3fcd --include-all-instances
```

- `vsftpd` must be active and `pasv_address` must match the attached public Elastic IP.
- Root cron runs `sync-cam-storage.sh` once per minute through `flock` so a slow 1-Mbit upload cannot create overlapping AWS CLI processes.
- The EC2 instance role must resolve through IMDS and allow writes to `s3://camstorageretschwil/`.
- The sync script must use `set -e`; local files are deleted only after `aws s3 sync` succeeds.

## Power And Dehumidifier Controls

Core function:

```text
storageretschwilPowerIoT
```

Check logs:

```powershell
aws logs tail /aws/lambda/storageretschwilPowerIoT --profile codex-terraform --region eu-central-1 --since 1h
```

Current dashboard logic:

- Power values from Shelly are treated as absolute values because the Shelly device can report negative watt values for positive consumption.
- One Shelly Cloud v2 request loads Power IoT and dehumidifier state together.
- Shelly status responses are cached for 15 seconds in DynamoDB. A distributed refresh lock prevents simultaneous dashboard and app polls from exceeding the Shelly Cloud rate limit.
- Switch commands retry with a short backoff when Shelly Cloud responds with `TOO_MANY_REQUESTS`.
- Power IoT OFF commands include `toggle_after: 30`; the remaining seconds are shown in the round power button.
- Dehumidifier state is inferred from the PlugS current power.
- ON target: click UniPlus switch and wait until measured power is above the configured ON threshold.
- OFF target: click UniPlus switch and wait until measured power is below the configured OFF threshold.
- Current ON threshold: `> 200 W`.
- Current OFF threshold: `< 100 W`, which keeps the low PlugS base load in the OFF range.
- Humidity automation starts when the HT3 reading exceeds the configured maximum humidity.
- Once started by automation, the dehumidifier remains active until humidity reaches `maximum - 1 percentage point` or lower.
- The Android high-humidity notification is sent once when a new automation cycle starts. It is re-armed only after humidity reaches the same `maximum - 1 percentage point` stop threshold.
- A separate Android device alert is sent once if humidity remains above the maximum after a 60-second startup grace period, automation is active, and PlugS power remains below `100 W`. The alert resets after the failure condition clears.

## Audit Costs

Core function:

```text
storageretschwilAuditCosts
```

Annual report:

```text
storageretschwilAnnualCostReport
storageretschwilAnnualCostReportJan1
```

Check logs:

```powershell
aws logs tail /aws/lambda/storageretschwilAuditCosts --profile codex-terraform --region eu-central-1 --since 1h
```

### AWS attribution

Dashboard and annual report use `UnblendedCost` for the project account specified in AWS Login, restricted to exact, case-sensitive `Project` values `Storage-Retschwil` and `Storage Retschwil`. The second value supports historical data. No service list or fallback adds shared or untagged costs. Historical totals can therefore be incomplete before cost allocation tags were active.

The two function archives each contain `index.mjs` and the same `project-costs.mjs`. Deploy both when changing the filter. Change the scope version in the shared module and the dashboard guard when attribution changes. The daily cache key is `auditCostsDailyCache#storage-retschwil-project-v1#<yyyy-mm-dd>`. Cached and browser responses must match the scope version.

To verify a change, compare daily and monthly costs with Cost Explorer using the same filters. Invoke the report with `{"previewOnly":true,"year":2026}` for an AWS-only preview. This path skips both the energy baseline update and email delivery. Use an appropriate year for the comparison.

`lastDay` prefers the latest completed/billable Cost Explorer day. The current UTC day can be returned by AWS as `Estimated` before usage has been rated, so it is intentionally skipped when it would show as an empty `CHF 0.00` current-day estimate.

The fourth AWS card shows the projected total for the month. The caption gives the largest service's share of that amount. Both projections use the current UTC day number and the number of days in the month.


## Android Push Notifications

Core function:

```text
storageretschwilPushNotifications
```

Firebase project:

```text
storage-retschwil
```

Android package:

```text
one.ortus.storageretschwil
```

Token store:

```text
DynamoDB: storageretschwilconfig/androidPushTokens
```

Check push Lambda logs:

```powershell
aws logs tail /aws/lambda/storageretschwilPushNotifications --profile codex-terraform --region eu-central-1 --since 1h
```

Send a direct test push:

```powershell
aws lambda invoke --function-name storageretschwilPushNotifications --profile codex-terraform --region eu-central-1 --cli-binary-format raw-in-base64-out --payload '{\"title\":\"Storage Retschwil Alert\",\"body\":\"Android push test\",\"data\":{\"type\":\"test\"}}' response.json
```

FCM messages are sent as data-only payloads. This lets the Android app create the notification locally with `NotificationHelper`, so tapping the notification opens the Storage Retschwil app through `GateActivity`.

Firebase `UNREGISTERED` and token-specific `INVALID_ARGUMENT` responses remove the stale registration from `storageretschwilconfig/androidPushTokens`. A successful direct test on `2026-09-18` sent to 20 valid registrations and removed 4 invalid registrations.

HT3 battery alerts are disabled because the HT3 now operates exclusively from external power. The external-power-disconnected alert remains active.

Measurement and flood alerts store the last sent alert signature in `storageretschwilconfig`. Identical alert values/states are suppressed until a relevant value changes.

## Metadata Audit

List all tagged project resources:

```powershell
aws resourcegroupstaggingapi get-resources --profile codex-terraform --region eu-central-1 --tag-filters Key=Project,Values=Storage-Retschwil
```

Runtime audit:

```powershell
aws lambda list-functions --profile codex-terraform --region eu-central-1 --query "Functions[].{Name:FunctionName,Runtime:Runtime,LastModified:LastModified}"
```

## Google Metadata Audit

Google project labels should include:

```text
project = storage-retschwil
storage_retschwil = true
managed_by = codex
owner = ip-skyit
```

Google Play listing should be maintained for:

```text
Title: Storage Retschwil
Short description: Private dashboard for Storage Retschwil monitoring, controls and alerts.
Contact email: ip@skyit.ch
Privacy policy: https://storageretschwil.ortus.one/privacy.html
```

Service account descriptions can be maintained after the Google IAM API is enabled for project `198845542006`.

Local Google Play Publisher API key:

```text
.local-secrets/google-play-publisher-service-account.json
```

Keep this file outside Git. It replaces ad-hoc references to files in the Windows Downloads folder.
