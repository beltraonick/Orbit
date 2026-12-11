// Every profile column a screen may read — everything except password_hash.
// The database only lets signed-in users read these (migration 061), so a
// select('*') on profiles from a screen would fail: list the columns.
export const PROFILE_PUBLIC_COLUMNS =
  'id, company_id, role, full_name, email, position, hourly_rate, avatar_url, phone, status, created_at, updated_at, language, auth_status, company_name, email_notifications, permissions, last_login_at, daily_rate, weekly_days_off'
