import { useId, type ChangeEvent } from 'react'
import type { AvatarPreview } from '../../hooks/useEditProfile'
import { buttonClassName } from '../ui/buttonStyles'
import { Button } from '../ui/Button'
import { Avatar } from './Avatar'
import { PROFILE_CONTENT } from './profileContent'

const C = PROFILE_CONTENT.edit
const ACCEPTED_TYPES = 'image/jpeg,image/png,image/webp'

interface AvatarFieldProps {
  name: string
  avatar: AvatarPreview
  onChoose: (file: File) => void
  onRemove: () => void
  onUndo: () => void
}

/**
 * The photo in EDIT PROFILE (Issue #57, D4): choosing a file only shows a local
 * preview; it is uploaded on "Zapisz zmiany". The file input is the real control
 * (visually styled as a button), so it works with the keyboard and its label.
 */
export function AvatarField({ name, avatar, onChoose, onRemove, onUndo }: AvatarFieldProps) {
  const inputId = useId()
  const hintId = useId()
  const isPending = avatar.change !== 'keep'

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onChoose(file)
    // Allows choosing the same file again after "Anuluj zmianę".
    event.target.value = ''
  }

  const chooseLabel = avatar.change === 'new' ? C.chooseOther : avatar.url ? C.choosePhoto : C.addPhoto

  return (
    <fieldset className="grid gap-4 rounded-2xl border border-line bg-white p-5 md:p-6">
      <legend className="sr-only">{C.photoLegend}</legend>
      <p aria-hidden="true" className="text-[13px] font-bold">
        {C.photoLegend}
      </p>
      {/* Mockup: photo beside its buttons; stacked only in the 300 px column on desktop. */}
      <div className="flex items-center gap-4 lg:flex-col lg:text-center">
      <Avatar
        name={name}
        url={avatar.url}
        label={avatar.change === 'new' ? C.newPhoto : C.currentPhoto}
        className="size-24 text-[96px] lg:size-[140px] lg:text-[140px]"
      />
      <div className="grid min-w-0 gap-2.5 lg:justify-items-center">
      <div className="flex flex-wrap gap-2.5 lg:justify-center">
        <label
          htmlFor={inputId}
          className={buttonClassName({
            variant: 'secondary',
            size: 'sm',
            className: 'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest',
          })}
        >
          {chooseLabel}
          <input
            id={inputId}
            type="file"
            accept={ACCEPTED_TYPES}
            aria-describedby={hintId}
            onChange={choose}
            className="sr-only"
          />
        </label>
        {isPending ? (
          <Button type="button" variant="text" size="sm" onClick={onUndo}>
            {C.undoPhoto}
          </Button>
        ) : (
          avatar.url && (
            <Button type="button" variant="danger" size="sm" onClick={onRemove}>
              {C.removePhoto}
            </Button>
          )
        )}
      </div>
      <p id={hintId} className="text-xs leading-relaxed text-muted">
        {C.photoHint}
      </p>
      </div>
      </div>
      <p role="status" className="min-h-5 text-[13px] font-semibold text-forest empty:min-h-0 lg:text-center">
        {avatar.change === 'new' ? C.pendingNew : avatar.change === 'remove' ? C.pendingRemove : ''}
      </p>
    </fieldset>
  )
}
