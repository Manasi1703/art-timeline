import { RiArrowRightLine } from '@remixicon/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Drawer, DrawerBody, DrawerFooter, DrawerHeader } from '@/components/base/drawer/drawer';
import { Notification } from '@/components/base/notification/notification';
import { Tag, TagGroup } from '@/components/base/tag-group/tag-group';
import { INDEXED, choicesFor } from '@/src/lib/timeline';
import type { PhotoDetection } from '@/src/types';

interface VerifyDrawerProps {
  detection: PhotoDetection | null;
  thumbUrl: string | null;
  onClose: () => void;
  onConfirm: (label: string) => void;
}

/** Bottom sheet: "Is this a bottle?" with close alternatives the user can pick instead. */
export function VerifyDrawer({ detection, thumbUrl, onClose, onConfirm }: VerifyDrawerProps) {
  const guess = detection?.label ?? null;
  const [choice, setChoice] = useState<string | null>(guess);
  useEffect(() => setChoice(guess), [guess, detection]);

  const indexed = choice !== null && INDEXED.has(choice);
  const title = guess ? `Is this a ${guess}?` : 'What is this?';
  const description = guess
    ? `Our vision model thinks it's a ${guess} (${Math.round((detection?.score ?? 0) * 100)}% sure). Correct it if not.`
    : 'Pick the closest match.';

  return (
    <Drawer placement="bottom" isOpen={detection !== null} onOpenChange={(open) => !open && onClose()}>
      {({ close }) => (
        <>
          <DrawerHeader title={title} description={description} />
          <DrawerBody className="flex flex-col gap-4">
            {thumbUrl && (
              <img src={thumbUrl} alt="Your object" className="size-20 rounded-2xl border border-border-button-default object-cover" />
            )}
            <TagGroup
              label="Closest match"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={choice ? [choice] : []}
              onSelectionChange={(keys) => {
                const [first] = [...keys];
                if (first !== undefined) setChoice(String(first));
              }}
            >
              {choicesFor(guess).map((c) => (
                <Tag key={c} id={c} textValue={INDEXED.has(c) ? c : `${c}, coming soon`}>
                  <span className="capitalize">{c}</span>
                  {!INDEXED.has(c) && <span className="text-text-tertiary"> · soon</span>}
                </Tag>
              ))}
            </TagGroup>
            {choice && !indexed && (
              <Notification
                status="information"
                title={`“${choice}” isn't indexed yet`}
                description="This prototype only has bottles for now."
              />
            )}
          </DrawerBody>
          <DrawerFooter>
            <Button variant="secondary" onClick={close}>
              Choose a different object
            </Button>
            <Button
              trailingIcon={RiArrowRightLine}
              disabled={!indexed}
              onClick={() => choice && onConfirm(choice)}
            >
              {choice ? `Show ${choice}s through time` : 'Pick a match'}
            </Button>
          </DrawerFooter>
        </>
      )}
    </Drawer>
  );
}
