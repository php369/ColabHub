import { Toaster as Sonner } from "sonner"
import { useTheme } from "../../contexts/ThemeContext"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
    // Was hardcoded theme="light" with bg-white/text-slate-950 class overrides
    // — toasts stayed a plain white box even in dark mode (and even on the
    // R21 force-light-only public routes it never actually used the app's
    // real color tokens, just Tailwind's raw slate scale). Now follows the
    // real theme and renders on Signal tokens, matching every other surface.
    const { mode, forceLight } = useTheme();
    // forceLight is a DOM-only override (onboarding / first-contact surfaces)
    // and is not reflected in `mode`, which still tracks the public or app
    // preference — without this, a dark landing-page theme leaks into toasts
    // on the otherwise light onboarding form.
    const toastTheme = forceLight ? "light" : mode;

    return (
        <Sonner
            theme={toastTheme}
            position="top-right"
            richColors
            closeButton
            className="toaster group"
            toastOptions={{
                classNames: {
                    toast:
                        "group toast group-[.toaster]:bg-surface group-[.toaster]:text-text group-[.toaster]:border-border group-[.toaster]:shadow-[0_8px_24px_oklch(0%_0_0/0.12)] group-[.toaster]:rounded-lg",
                    description: "group-[.toast]:text-textSecondary",
                    actionButton:
                        "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
                    cancelButton:
                        "group-[.toast]:bg-surfaceAlt group-[.toast]:text-textSecondary",
                    closeButton:
                        "group-[.toast]:bg-surface group-[.toast]:border-border group-[.toast]:text-textSecondary",
                },
            }}
            {...props}
        />
    )
}

export { Toaster }
