import { RiArrowRightLine, RiFlashlightLine, RiSearchEyeLine } from '@remixicon/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Drawer, DrawerBody, DrawerFooter, DrawerHeader } from '@/components/base/drawer/drawer';
import { Input } from '@/components/base/input/input';
import { Notification } from '@/components/base/notification/notification';
import { Spinner } from '@/components/base/spinner/spinner';
import { Tag, TagGroup } from '@/components/base/tag-group/tag-group';
import { DESKTOP, useMediaQuery } from '@/src/lib/useMediaQuery';

export interface Guess {
  label: string;
  score: number;
}

interface VerifyDrawerProps {
  isOpen: boolean;
  guesses: Guess[] | null; // null while the vision model is still thinking
  thumbUrl: string | null;
  indexed: Set<string>;
  onClose: () => void;
  onConfirm: (label: string) => void;
}

/** Bottom sheet: "Is this a bottle?" with the model's top guesses, plus free text for anything else. */
export function VerifyDrawer({ isOpen, guesses, thumbUrl, indexed, onClose, onConfirm }: VerifyDrawerProps) {
  const top = guesses?.[0]?.label ?? null;
  const [choice, setChoice] = useState<string | null>(top);
  const [custom, setCustom] = useState('');
  useEffect(() => {
    setChoice(top);
    setCustom('');
  }, [top, isOpen]);

  const desktop = useMediaQuery(DESKTOP);
  const picked = custom.trim().toLowerCase() || choice;
  const isIndexed = picked !== null && indexed.has(picked);
  const title = guesses === null ? 'Looking closer…' : top ? `Is this a ${top}?` : 'What is this?';
  const description =
    guesses === null
      ? 'Naming the object on your device. The first time downloads the model.'
      : top
        ? `Best guess: ${top} (${Math.round((guesses[0].score ?? 0) * 100)}% sure). Pick another or type your own.`
        : 'Type what it is.';

  return (
    <Drawer placement={desktop ? 'end' : 'bottom'} isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      {({ close }) => (
        <>
          <DrawerHeader title={title} description={description} />
          <DrawerBody className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              {thumbUrl && (
                <img src={thumbUrl} alt="Your object" className="size-20 rounded-2xl border border-border-button-default object-cover" />
              )}
              {guesses === null && <Spinner size="lg" />}
            </div>
            {guesses && guesses.length > 0 && (
              <TagGroup
                label="Closest match"
                selectionMode="single"
                selectedKeys={choice && !custom ? [choice] : []}
                onSelectionChange={(keys) => {
                  const [first] = [...keys];
                  if (first !== undefined) {
                    setChoice(String(first));
                    setCustom('');
                  }
                }}
              >
                {guesses.map((g) => (
                  <Tag key={g.label} id={g.label} textValue={g.label}>
                    <span className="capitalize">{g.label}</span>
                  </Tag>
                ))}
              </TagGroup>
            )}
            <Input label="Something else?" placeholder="e.g. hairbrush, lantern, sword" value={custom} onChange={setCustom} />
            {picked && (
              <Notification
                status={isIndexed ? 'success' : 'information'}
                icon={isIndexed ? RiFlashlightLine : RiSearchEyeLine}
                title={isIndexed ? 'Ready instantly' : 'We will search museums live'}
                description={
                  isIndexed
                    ? `“${picked}” is precomputed across seven open collections.`
                    : `“${picked}” isn't precomputed. Matches stream in over a few minutes as each artwork is checked on your device.`
                }
              />
            )}
          </DrawerBody>
          <DrawerFooter>
            <Button variant="secondary" onClick={close}>
              Choose a different object
            </Button>
            <Button trailingIcon={RiArrowRightLine} disabled={!picked} onClick={() => picked && onConfirm(picked)}>
              {picked ? `Show ${picked} through time` : 'Pick a match'}
            </Button>
          </DrawerFooter>
        </>
      )}
    </Drawer>
  );
}
