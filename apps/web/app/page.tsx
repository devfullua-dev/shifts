import { apiRoutes } from '@shifts/contracts'
import { redirect } from 'next/navigation'
import { callApi } from '@/api'
import { Form } from '@/components/form'
import { getT } from '@/i18n'
import { currentUser, homeOf } from '@/session'

export default async function SignIn() {
  const user = await currentUser()
  if (user) redirect(homeOf(user))
  const [answer, t] = await Promise.all([callApi(apiRoutes.listUsers), getT()])
  return (
    <>
      <h1>{t('auth.title')}</h1>
      {answer.ok ? (
        <ul className="cards">
          {answer.data.users.map((person) => (
            <li key={person.id}>
              <Form target={{ form: 'signIn' }}>
                <input type="hidden" name="userId" value={person.id} />
                <button type="submit">{t('auth.signInAs', { name: person.name })}</button>{' '}
                <span>{t(`role.${person.role}`)}</span>
              </Form>
            </li>
          ))}
        </ul>
      ) : (
        <p role="alert" className="error">
          {t('problem.unavailable')}
        </p>
      )}
    </>
  )
}
