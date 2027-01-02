import { FORM_ICONS } from '/@/renderer/features/classical/utils/form-icons';
import { Form } from '/@/renderer/features/classical/utils/piece-kinds';
import { Drawing } from '/@/shared/components/icon/drawing';

export const FormIcon = ({ form, size }: { form: Form; size: number }) => (
    <Drawing shapes={FORM_ICONS[form]} width={size} />
);
