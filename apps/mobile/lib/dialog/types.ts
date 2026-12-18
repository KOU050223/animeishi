export type AlertDialog = (
  title: string,
  message: string,
  options: {
    okLabel: string;
    onClose?: () => void;
  },
) => void;

export type ConfirmDialog = (
  title: string,
  message: string,
  onConfirm: () => void,
  options: {
    confirmLabel: string;
    cancelLabel: string;
    destructive?: boolean;
    onCancel?: () => void;
  },
) => void;
