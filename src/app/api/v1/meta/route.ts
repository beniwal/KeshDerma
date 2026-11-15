import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { minAppVersion } from '@/lib/api/v1/version'
import { API_VERSION, type Meta } from '@/lib/api/v1/contract/common'
import { getClinicFresh } from '@/lib/settings'
import { publicKeyId } from '@/lib/razorpay/config'

/** What an app checks on launch: the minimum versions (to prompt an update) and public settings. */
export const GET = withApi({ auth: 'none' }, async () => {
  const clinic = await getClinicFresh()
  const meta: Meta = {
    api_version: API_VERSION,
    min_app_versions: { admin: minAppVersion('admin'), patient: minAppVersion('patient') },
    clinic: { name: clinic.name },
    payments: { razorpay_key_id: publicKeyId() },
  }
  return ok(meta)
})
