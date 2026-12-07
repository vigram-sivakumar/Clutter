import { open } from '@tauri-apps/plugin-dialog';
import { Button } from '@components/button/Button';
import './ImagePicker.Upload.css';

interface ImagePickerUploadProps {
  onSubmit: (filePath: string) => void;
  extensions?: readonly string[];
}

export function ImagePickerUpload({ onSubmit, extensions = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] }: ImagePickerUploadProps) {
  const handleSelect = async () => {
    const filePath = await open({
      multiple: false,
      directory: false,
      filters: [
        {
          name: 'Images',
          extensions: [...extensions],
        },
      ],
    });

    if (typeof filePath === 'string') {
      onSubmit(filePath);
    }
  };

  return (
    <div className="image-picker-upload">
      <Button variant="primary" onClick={handleSelect}>
        Upload
      </Button>
      <span className="input__hint">Select an image from your computer</span>
    </div>
  );
}
