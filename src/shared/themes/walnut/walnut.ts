import { AppThemeConfiguration } from '/@/shared/themes/app-theme-types';

export const walnut: AppThemeConfiguration = {
    app: {
        'overlay-header':
            'linear-gradient(transparent 0%, rgb(32 23 19 / 85%) 100%), var(--theme-background-noise)',
        'overlay-subheader':
            'linear-gradient(180deg, rgb(32 23 19 / 5%) 0%, var(--theme-colors-background) 100%), var(--theme-background-noise)',
        'scrollbar-handle-active-background': 'rgba(255, 224, 193, 30%)',
        'scrollbar-handle-background': 'rgba(255, 224, 193, 10%)',
        'scrollbar-handle-border-radius': '999px',
        'scrollbar-handle-hover-background': 'rgba(255, 224, 193, 20%)',
    },
    colors: {
        background: 'rgb(32, 23, 19)',
        'background-alternate': 'rgb(27, 19, 15)',
        black: 'rgb(33, 23, 18)',
        foreground: 'rgb(255, 243, 229)',
        'foreground-muted': 'rgb(197, 174, 158)',
        primary: 'rgb(242, 177, 133)',
        'state-error': 'rgb(229, 115, 104)',
        'state-info': 'rgb(161, 191, 210)',
        'state-success': 'rgb(137, 187, 171)',
        'state-warning': 'rgb(244, 197, 132)',
        surface: 'rgb(43, 32, 26)',
        'surface-foreground': 'rgb(255, 243, 229)',
        white: 'rgb(255, 243, 229)',
    },
    // generateColors('rgb(242, 177, 133)')[3] is exactly #f2b185
    mantineOverride: {
        primaryShade: { dark: 3, light: 3 },
    },
    mode: 'dark',
};
