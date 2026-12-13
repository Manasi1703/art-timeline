import { RiExternalLinkLine } from '@remixicon/react';
import { ButtonLink } from '@/components/base/buttons/button';
import { Chip } from '@/components/base/badges/chip';
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/base/modal/modal';
import type { Artwork } from '@/src/types';

interface ArtworkModalProps {
  item: Artwork | null;
  onClose: () => void;
}

/** Full artwork with the detected object outlined, its facts, and a link to the museum's page. */
export function ArtworkModal({ item, onClose }: ArtworkModalProps) {
  return (
    <Modal size="lg" isOpen={item !== null} onOpenChange={(open) => !open && onClose()}>
      {item && (
        <>
          <ModalHeader title={item.title} description={`${item.artist} · ${item.dateDisplay}`} />
          <ModalBody className="flex flex-col gap-4">
            <figure className="grid place-items-center rounded-2xl bg-background-secondary-default p-3">
              <div className="relative overflow-hidden rounded-md">
                <img src={item.image} alt={item.title} referrerPolicy="no-referrer" className="block max-h-[50dvh] max-w-full" />
                <span
                  aria-hidden
                  className="absolute rounded-md border-2 border-accent-500 shadow-[0_0_0_9999px_rgb(0_0_0/0.25)]"
                  style={{
                    left: `${item.detection.box.x * 100}%`,
                    top: `${item.detection.box.y * 100}%`,
                    width: `${item.detection.box.w * 100}%`,
                    height: `${item.detection.box.h * 100}%`,
                  }}
                />
              </div>
            </figure>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Fact label="Medium" value={item.medium || '—'} />
              <Fact label="Type" value={item.classification || '—'} />
              <Fact label="Collection" value={item.source} />
              <div className="flex flex-col gap-1">
                <dt className="text-caption-1-medium text-text-tertiary">Match</dt>
                <dd>
                  <Chip color={item.detection.score >= 0.3 ? 'lime' : 'yellow'}>
                    {Math.round(item.detection.score * 100)} / 100
                  </Chip>
                </dd>
              </div>
            </dl>
          </ModalBody>
          <ModalFooter>
            <ButtonLink href={item.url} target="_blank" rel="noopener noreferrer" trailingIcon={RiExternalLinkLine} aria-label={`View source at ${item.source} (opens in a new tab)`}>
              View source
            </ButtonLink>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-caption-1-medium text-text-tertiary">{label}</dt>
      <dd className="text-body-regular text-text-primary">{value}</dd>
    </div>
  );
}
