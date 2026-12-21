import type { Locale } from '@shifts/contracts'
import { createTranslator } from 'next-intl'
import pl from '../messages/pl.json'
import uk from '../messages/uk.json'
import { currentLocale } from './session'

export type Messages = typeof uk

export const messagesOf: Record<Locale, Messages> = { uk, pl }

export const translator = (locale: Locale) =>
  createTranslator({ locale, messages: messagesOf[locale] })

export const getT = async () => translator(await currentLocale())
