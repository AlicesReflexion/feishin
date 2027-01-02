import { FORM_ICONS } from '/@/renderer/features/classical/utils/form-icons';
import { Form } from '/@/renderer/features/classical/utils/piece-kinds';
import { Drawing, prepareDrawing } from '/@/shared/components/icon/drawing';

// So that the first page of a composer doesn't have to, while their portrait flies there
const prepare = ([shapes, ...rest]: string[][]) => {
    if (!shapes) return;
    window.requestIdleCallback?.(() => {
        prepareDrawing(shapes);
        prepare(rest);
    });
};
prepare(Object.values(FORM_ICONS));

export const FormIcon = ({ form, size }: { form: Form; size: number }) => (
    <Drawing shapes={FORM_ICONS[form]} width={size} />
);
