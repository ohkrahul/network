'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

/** A delete button that asks first: deleting a listing can't be undone. */
export function ConfirmDelete({
  action,
  labels,
}: {
  action: () => Promise<void>
  labels: { delete: string; title: string; body: string; cancel: string }
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="destructive">{labels.delete}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{labels.cancel}</Button>
          </DialogClose>
          <form action={action}>
            <Button variant="destructive" className="w-full">
              {labels.delete}
            </Button>
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
