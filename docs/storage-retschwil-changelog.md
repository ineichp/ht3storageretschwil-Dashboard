# Storage Retschwil Changelog

## 2026-12-22

- Added Frankfurt Rekognition video analysis and HT3 usage to project costs, including overlap handling for shared IoT days. Show the month-to-date amount, monthly projection and year-to-date amount by service.

- Restricted AWS totals, daily averages, monthly estimates and annual reporting to the project account and exact Project tags. Unassigned charges are excluded.
- Versioned the daily cost cache and dashboard assets. The monthly total now shows the leading service's estimated share underneath.
- Added an AWS-only preview for the annual report that leaves energy readings and email delivery untouched.

## 2026-11-22

- Added a 60-second startup grace period before the Android app can report that humidity is above its maximum while the dehumidifier is not running.
- Based the grace period on the persisted automation start time, without adding a timer service or another AWS resource.

## 2026-11-18

- Added a deduplicated Android alert when humidity remains above its maximum after automation has already started but PlugS power still confirms that the dehumidifier is not running.
- Kept the first threshold-crossing measurement free of this failure alert so the dehumidifier has one full HT3 reporting interval to start.

## 2026-10-21

- Added a one-percentage-point humidity hysteresis: automation starts above the configured maximum and stops at `maximum - 1 percentage point`.
- Changed measurement notifications to one Android push per active threshold cycle; high humidity is re-armed only after the automation stop threshold is reached.
- Replaced the verbose red dehumidifier automation tag with a compact red automation icon in the dashboard and Android WebView.

## 2026-09-18

- Recovered the camera upload EC2 instance from an impaired/OOM state and resized it from `t3.nano` to `t3.micro`.
- Corrected the FTP passive address to the current Elastic IP and restored S3 synchronization through the attached EC2 role.
- Added a locked camera sync script that prevents overlapping uploads and never deletes local videos after a failed S3 sync.
- Migrated Power IoT status reads to one batched Shelly Cloud v2 request for both devices.
- Added a 30-second device-side Power IoT flip-back timer and a live countdown in the dashboard/app power button.
- Corrected the dehumidifier OFF inference threshold from 10 W to 100 W for the current 34 W PlugS base load.
- Removed the HT3 battery display and HT3 low-battery alert while retaining external-power monitoring.
- Added automatic cleanup of invalid FCM registrations and verified production push delivery.
- Updated Lambda and EC2 descriptions plus the standard Storage Retschwil tags for all changed AWS resources.
- Completed a 47-resource regional tag audit and added the missing project/owner tags to the Firebase service-account secret.

## 2026-07-26

- Submitted Android app release `1.0.8` / `versionCode 9` targeting Android 16 / API level 36 to satisfy the Google Play target API policy warning.
- Updated the public privacy policy after WhatsApp/CallMeBot decommissioning so alert delivery is documented as Android app push notifications only.
- Bumped the service worker shell cache to ensure Google Play and browsers receive the current privacy policy page.

## 2026-07-18

- Decommissioned WhatsApp/CallMeBot alert delivery. Measurement, flood, device, and video detection alerts now use Android app notifications only.
- Removed CallMeBot Lambda environment variables and cleaned stale WhatsApp alert state from `storageretschwilconfig`.
- Added automatic backend setting refresh for dashboard controls so threshold and notification changes made in the web dashboard appear in the Android app without closing and reopening the app.
- Submitted Android app release `1.0.7` / `versionCode 8` so tapping/opening a Storage Retschwil notification actively clears app notifications.
- Changed Audit Costs `lastDay` selection so the dashboard prefers the latest completed/billable day and no longer shows the current empty Cost Explorer estimate as `CHF 0.00`.
- Bumped the Audit Costs daily cache key to `storage-retschwil-services-v3`.
- Added unchanged-state suppression for measurement and flood alerts so Android push notifications are only sent when the alert values/state changed since the last sent notification.
- Changed Firebase Cloud Messaging payloads to data-only messages for Storage Retschwil alerts so the Android app creates the notification locally and attaches the app-opening intent consistently.

## 2026-07-16

- Bumped dashboard asset and service-worker cache versions after Audit Costs estimate changes and added a frontend guard so month estimate cannot render lower than month-to-date.
- Rechecked AWS tags for Cost Explorer-relevant supporting resources and added missing standard tags to EC2 root volume, ENI, security group, Elastic IP, API Gateway default stage, and selected CloudWatch log groups.
- Changed the Audit Costs estimate card from top-service projection to full Storage Retschwil month projection.
- Corrected Audit Costs from tag-only scope to Storage Retschwil service-scope because tag-only excluded AWS Cost Explorer and other project-relevant shared service costs.
- Changed the Audit Costs top service card to show the projected full-month cost for the current top Storage Retschwil service.
- Replaced the attempted tag-only audit cost scope with service-scope reporting so Month-to-date no longer shows the whole AWS account but still includes project-relevant untaggable/shared service costs.
- Moved the local Google Play Publisher API service account reference into `.local-secrets/google-play-publisher-service-account.json`; the private key remains gitignored.
- Submitted Android app release `1.0.6` / `versionCode 7` to address Google Play release dashboard recommendations:
  - edge-to-edge inset handling for Android 15+
  - removed deprecated status/navigation bar color APIs
  - removed fixed portrait activity restrictions
  - enabled R8 minification and resource shrinking
- Added native Android startup version check in app release `1.0.5` / `versionCode 6`.
- Added `android-version.json` as the dashboard-hosted source of truth for the latest Android app version.
- Set `android-version.json` back to the actually public Play Store version while `1.0.5` is still in Google review.
- Removed Google Play tester group assignments from the historical `internal` and `alpha` tracks.
- Added the Google Play App Signing SHA-256 fingerprint to `.well-known/assetlinks.json` so Android can open `storageretschwil.ortus.one` links directly in the installed app.
- Added Android push notification reliability fixes in app release `1.0.4` / `versionCode 5`.
- Updated the `storageretschwilPushNotifications` Lambda payload so `title` and `body` are available as FCM data fields.
- Confirmed direct Android push test delivery through Firebase with `sent: 3` and `failed: 0`.
- Applied Google Cloud project labels for `storage-retschwil`:
  - `project = storage-retschwil`
  - `storage_retschwil = true`
  - `managed_by = codex`
  - `owner = ip-skyit`
- Updated Google Play listing metadata for `one.ortus.storageretschwil`.
- Documented Google/Firebase/Play operations and the required metadata rule for future changes.
- Noted that Google service account descriptions still require the Google IAM API to be enabled for project `198845542006`.

## 2026-07-11

- Harmonized AWS resource tagging for Storage Retschwil resources.
- Standardized core tags:
  - `Project = Storage-Retschwil`
  - `Storage-Retschwil = true`
  - `ManagedBy = Terraform`
  - `Owner = Codex`
- Added or normalized `Name` and `Description` tags across Lambda, DynamoDB, S3, EC2, API Gateway, Amplify, Cognito, SNS, EventBridge, IoT, CloudWatch Logs, IAM roles, IAM policies, and Resource Groups.
- Added missing IAM role descriptions where supported.
- Verified that 38 resources are returned by the `Project=Storage-Retschwil` tag filter in `eu-central-1`.
- Added Git-tracked documentation for operations, runbook, architecture, and changelog.

## Notes

- No production resource names were changed.
- Legacy names with typos were left in place to avoid breaking ARN-based integrations.
- Existing alert behavior was not changed by this metadata update.
