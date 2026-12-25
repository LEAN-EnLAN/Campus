import { buttonVariants } from './button'

/**
 * `window.confirm`, drawn as ours: a question that something outside React has to
 * ask (the editor guard, before losing text). Escape and the scrim mean "no".
 */
export function askToConfirm({
  title,
  body,
  confirm,
  cancel = 'Cancelar',
}: {
  title: string
  body: string
  confirm: string
  cancel?: string
}): Promise<boolean> {
  const dialog = document.createElement('dialog')
  dialog.className = 'confirm'
  dialog.setAttribute('role', 'alertdialog')

  const heading = document.createElement('h2')
  heading.id = 'confirm-title'
  heading.textContent = title
  dialog.setAttribute('aria-labelledby', heading.id)
  const text = document.createElement('p')
  text.id = 'confirm-body'
  text.textContent = body
  dialog.setAttribute('aria-describedby', text.id)

  const actions = document.createElement('form')
  actions.method = 'dialog'
  const button = (label: string, value: string, variant: 'secondary' | 'danger') => {
    const el = document.createElement('button')
    el.type = 'submit'
    el.value = value
    el.textContent = label
    el.className = buttonVariants({ variant })
    return el
  }
  // The safe answer comes first, so it is the one that gets the focus.
  actions.append(button(cancel, 'no', 'secondary'), button(confirm, 'yes', 'danger'))
  dialog.append(heading, text, actions)
  document.body.append(dialog)

  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(dialog.returnValue === 'yes')
    })
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close('no')
    })
    dialog.showModal()
  })
}
