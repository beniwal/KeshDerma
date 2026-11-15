import { Linking } from 'react-native'
import { useRouter } from 'expo-router'
import { formatPhone } from '@keshderma/shared'
import { Button, Card, Details, Notice, Screen, Segmented, T, confirm } from '@keshderma/ui'
import { useState } from 'react'
import { APP_VERSION, SITE_URL } from '@/api'
import { useAuth } from '@/auth'
import { errorText, useLang, type Lang } from '@/lang'

/** Profile, language, the legal pages, sign out and account deletion. */
export default function Profile() {
  const router = useRouter()
  const { me, signOut, deleteAccount, updateProfile } = useAuth()
  const { s, lang, setLang } = useLang()
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)

  async function changeLang(l: Lang) {
    await setLang(l)
    if (me) await updateProfile({ locale: l }).catch((err) => setNotice({ text: errorText(err, s, lang), tone: 'danger' }))
  }

  return (
    <Screen>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      {me ? (
        <Card title={me.name} right={<Button title={s.profile.edit} variant="ghost" onPress={() => router.push('/profile-edit')} />}>
          <Details items={[[s.profile.phone, formatPhone(me.phone)], [s.profile.email, me.email]]} />
        </Card>
      ) : (
        <Card>
          <T>{s.profile.signedOut}</T>
          <Button title={s.profile.signIn} onPress={() => router.push('/sign-in')} style={{ marginTop: 10 }} />
        </Card>
      )}

      <Card title={s.profile.language}>
        <Segmented<Lang> value={lang} onChange={(l) => void changeLang(l)} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }]} />
      </Card>

      <Card padded={false}>
        <Button title={s.profile.privacy} variant="ghost" onPress={() => Linking.openURL(`${SITE_URL}/${lang}/privacy`)} />
        <Button title={s.profile.terms} variant="ghost" onPress={() => Linking.openURL(`${SITE_URL}/${lang}/terms`)} />
        <Button title={s.profile.website} variant="ghost" onPress={() => Linking.openURL(`${SITE_URL}/${lang}`)} />
      </Card>

      {me ? (
        <>
          <Button title={s.profile.signOut} variant="light" onPress={async () => (await confirm(s.profile.signOutConfirm, '', s.profile.signOut, false, s.common.cancel)) && signOut()} />
          <Button
            title={s.profile.deleteAccount}
            variant="danger"
            onPress={async () => {
              if (!(await confirm(s.profile.deleteTitle, s.profile.deleteBody, s.profile.deleteYes, true, s.common.cancel))) return
              try {
                await deleteAccount()
                setNotice({ text: s.profile.deleted, tone: 'green' })
              } catch (err) {
                setNotice({ text: errorText(err, s, lang), tone: 'danger' })
              }
            }}
          />
        </>
      ) : null}
      <T variant="small" style={{ textAlign: 'center' }}>{`KeshDerma Clinic ${APP_VERSION}`}</T>
    </Screen>
  )
}
