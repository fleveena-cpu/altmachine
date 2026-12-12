import type { ReactNode } from "react";
import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
  type DialogProps as AriaDialogProps,
} from "react-aria-components";
import "./components.css";

export interface AmDialogProps extends Omit<AriaDialogProps, "children"> {
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** Confirmation dialog (discard edits, stop job). Esc and the overlay close it; focus is trapped inside. */
export function AmDialog({
  title,
  isOpen,
  onOpenChange,
  children,
  footer,
  ...props
}: AmDialogProps) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className="am-dialog__overlay"
    >
      <Modal className="am-dialog__modal">
        <AriaDialog {...props} className="am-dialog">
          <Heading slot="title" className="am-dialog__title">
            {title}
          </Heading>
          <div className="am-dialog__body">{children}</div>
          {footer ? <div className="am-dialog__footer">{footer}</div> : null}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
