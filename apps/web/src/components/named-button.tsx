import { useId } from 'react'

interface Props {
  /** Id of the text that says which row the button belongs to. */
  about: string
  name?: string
  value?: string
  children: string
}

/** A button of a list: its accessible name includes the row, so no two names are alike. */
export function NamedButton({ about, children, ...rest }: Props) {
  const id = useId()
  return (
    <button type="submit" id={id} aria-labelledby={`${id} ${about}`} {...rest}>
      {children}
    </button>
  )
}
