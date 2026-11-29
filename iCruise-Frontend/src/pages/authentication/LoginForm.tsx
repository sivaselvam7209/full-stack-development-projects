import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Form,
  FormField,
  FormItem,
  FormControl,
  FormMessage,
} from "@/components/ui/form";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Mail, Lock, Eye, EyeOff } from "lucide-react";
import Loginlogo from "@/assets/icruise-logo.png";
import MicrosoftLogo from "@/assets/LoginMs.png";
import GoogleLogo from "@/assets/LoginGoogle.png";
import DeviceSignInModal from "@/components/DeviceSignInModal";
import { usesCodeSignIn } from "@/utils/codeSignIn";

interface LoginFormProps {
  onForgotPassword: () => void;
}

/* ------------------ ALLOWED DOMAINS ------------------ */
const ALLOWED_DOMAINS = [
  "gmail.com","outlook.com","hotmail.com","live.com","msn.com",
  "yahoo.com","yahoo.co.in","yahoo.co.uk",
  "icloud.com","me.com","mac.com",
  "aol.com","protonmail.com","proton.me",
  "zoho.com","gmx.com","yandex.com","mail.com",
  "rediffmail.com","indiatimes.com","in.com",
  "thestackly.com",
];

/* ------------------ ZOD SCHEMA ------------------ */
const loginSchema = z.object({
  role: z.enum(["partner", "admin"]),
  email: z
    .string()
    .min(1, "Email is required.")
    .email({ message: "Please enter a valid email address (e.g. name@gmail.com)." })
    .max(255)
    .refine(
      (email) => {
        const domain = email.split("@")[1]?.toLowerCase();
        return ALLOWED_DOMAINS.includes(domain);
      },
      { message: "Email domain not allowed. Use a recognised provider (e.g. gmail.com, outlook.com)." }
    ),
  password: z
    .string()
    .min(1, "Password is required.")
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be under 128 characters."),
  remember: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

/* ------------------ COMPONENT ------------------ */
// Back from Google / Microsoft (the backend's /auth/*/callback): ?oauth=success
// &role=… — logged in as that role; ?oauth_error=…&role=… — why not (e.g. the
// email isn't an admin), shown under the form with the role still picked.
const oauthReturn = (() => {
  const params = new URLSearchParams(window.location.search);
  const role = params.get("role");
  return {
    success: params.get("oauth") === "success",
    error: params.get("oauth_error") || "",
    role: role === "admin" || role === "partner" ? role : null,
  };
})();

const LoginForm = ({ onForgotPassword }: LoginFormProps) => {
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState(oauthReturn.error);
  const [loading, setLoading] = useState(false);
  // Google / Microsoft sign-in with a code (the test server's http://<IP>)
  const [codeSignIn, setCodeSignIn] = useState<{ provider: "google" | "microsoft"; role: string } | null>(null);
  const navigate = useNavigate();

  // A Google / Microsoft sign-in that came back: on to the dashboard of the
  // role it was checked against, and the address bar cleaned either way
  useEffect(() => {
    if (!oauthReturn.success && !oauthReturn.error) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (oauthReturn.success && oauthReturn.role) {
      sessionStorage.setItem("icruise_role", oauthReturn.role);
      navigate(oauthReturn.role === "partner" ? "/partner/dashboard" : "/dashboard", { state: { showSuccess: true } });
    }
  }, [navigate]);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",   // validate after first touch, then real-time on change
    defaultValues: {
      role: oauthReturn.role ?? "partner",
      email: "",
      password: "",
      remember: false,
    },
  });

  // Google / Microsoft sign-in for the role picked above: the backend checks the
  // account's email is that admin / partner (nothing is created for them).
  // Partners are kept out during maintenance, as with a password login.
  const startSocialLogin = async (provider: "google" | "microsoft") => {
    setApiError("");
    const role = form.getValues("role");
    if (role === "partner") {
      try {
        const annRes = await fetch(`${import.meta.env.VITE_API_BASE_URL}/announcements/active`, { credentials: "include" });
        const annData = await annRes.json().catch(() => ({}));
        const active = Array.isArray(annData?.announcements) ? annData.announcements : [];
        if (active.length > 0) {
          const a = active[0];
          setApiError(
            a?.title
              ? `${a.title} — partner login is temporarily unavailable during maintenance.`
              : "The platform is under maintenance — partner login is temporarily unavailable. Please try again later."
          );
          return;
        }
      } catch { /* if the check fails, go on to the sign-in */ }
    }
    // Google / Microsoft won't send the sign-in back to this address (http://<IP>):
    // sign in with a code instead — same role check on the server
    if (usesCodeSignIn()) {
      setCodeSignIn({ provider, role });
      return;
    }
    window.location.href = `${import.meta.env.VITE_API_BASE_URL}/auth/${provider}/login?role=${encodeURIComponent(role)}`;
  };

  const onSubmit = async (data: LoginFormValues) => {
    setApiError("");
    setLoading(true);
    try {
      // During maintenance, PARTNER login is blocked but ADMIN can still sign in.
      if (data.role === "partner") {
        try {
          const annRes = await fetch(`${import.meta.env.VITE_API_BASE_URL}/announcements/active`, {
            credentials: "include",
          });
          const annData = await annRes.json().catch(() => ({}));
          const active = Array.isArray(annData?.announcements) ? annData.announcements : [];
          if (active.length > 0) {
            const a = active[0];
            setApiError(
              a?.title
                ? `${a.title} — partner login is temporarily unavailable during maintenance.`
                : "The platform is under maintenance — partner login is temporarily unavailable. Please try again later."
            );
            setLoading(false);
            return;
          }
        } catch { /* if the check fails, fall through to a normal login attempt */ }
      }

      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/admin/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (response.ok) {
        const resData = await response.json().catch(() => ({}));
        const role = (resData.role?.toLowerCase() || data.role) as string;
        sessionStorage.setItem("icruise_role", role);
        const destination = role === "partner" ? "/partner/dashboard" : "/dashboard";
        navigate(destination, { state: { showSuccess: true } });
      } else {
        const err = await response.json().catch(() => null);
        if (response.status === 429) {
          setApiError(err?.detail || "Account temporarily locked. Please try again later.");
        } else {
          setApiError(err?.detail || "Invalid email or password. Please try again.");
        }
      }
    } catch {
      setApiError("Server error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Welcome Section */}
      <div className="mb-6 flex flex-col items-center text-center">
        <img
          src={Loginlogo}
          alt="iCruiseEgypt"
          className="h-16 w-16 rounded-xl mb-3"
        />
        <h1 className="font-semibold" style={{ fontSize: "40px", lineHeight: "1.2", color: "#313131" }}>
          Welcome to iCruise
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Login to access your iCruiseEgypt account
        </p>
      </div>

      {/* Form */}
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="max-w-md space-y-4"
        >
          {/* Role Select */}
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <FormItem>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Select Role to Login
                </label>
                <FormControl>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="h-10 rounded-lg border-input text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="partner">Partner</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage className="text-red-500 text-sm mt-1" />
              </FormItem>
            )}
          />

          {/* Email Field */}
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <FormControl>
                    <Input
                      type="text"
                      placeholder="example@gmail.com"
                      className="h-10 rounded-lg border-input pl-9 text-sm"
                      {...field}
                    />
                  </FormControl>
                </div>
                <FormMessage className="text-red-500 text-sm mt-1" />
              </FormItem>
            )}
          />

          {/* Password Field */}
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <FormControl>
                    <Input
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className="h-10 rounded-lg border-input pl-9 pr-9 text-sm"
                      {...field}
                    />
                  </FormControl>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <FormMessage className="text-red-500 text-sm mt-1" />
              </FormItem>
            )}
          />

          {/* Remember + Forgot */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Checkbox
                id="remember"
                checked={form.watch("remember")}
                onCheckedChange={(checked) =>
                  form.setValue("remember", Boolean(checked))
                }
              />
              <label
                htmlFor="remember"
                className="text-xs text-foreground cursor-pointer"
              >
                Remember me
              </label>
            </div>
            <button
              type="button"
              onClick={onForgotPassword}
              className="text-xs font-medium text-[#FF8682] hover:text-[#FF8682]/80"
            >
              Forgot Password?
            </button>
          </div>

          {/* API error banner */}
          {apiError && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <p className="text-red-500 text-sm">{apiError}</p>
            </div>
          )}

          {/* Login Button */}
          <Button
            type="submit"
            variant="cruise"
            className="h-10 w-full text-sm"
            disabled={loading}
          >
            {loading ? "Logging in…" : "Login to Your Account"}
          </Button>

          {/* Divider */}
          <div className="flex items-center gap-4">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">Or login with</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Social Buttons — Google, then Microsoft */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="social"
              className="h-10"
              type="button"
              title="Login with Google"
              onClick={() => startSocialLogin("google")}
            >
              <img src={GoogleLogo} alt="Google" className="h-5 w-5 object-contain" />
            </Button>
            <Button
              variant="social"
              className="h-10"
              type="button"
              title="Login with Microsoft"
              onClick={() => startSocialLogin("microsoft")}
            >
              <img src={MicrosoftLogo} alt="Microsoft" className="h-5 w-5 object-contain" />
            </Button>
          </div>
        </form>
      </Form>

      {codeSignIn && (
        <DeviceSignInModal
          provider={codeSignIn.provider}
          role={codeSignIn.role}
          onClose={() => setCodeSignIn(null)}
          onSignedIn={(result) => {
            const role = result.role === "partner" ? "partner" : "admin";
            setCodeSignIn(null);
            sessionStorage.setItem("icruise_role", role);
            navigate(result.redirect || (role === "partner" ? "/partner/dashboard" : "/dashboard"), { state: { showSuccess: true } });
          }}
          onRefused={(detail) => {
            setCodeSignIn(null);
            setApiError(detail || "Sign-in failed. Please try again.");
          }}
        />
      )}
    </>
  );
};

export default LoginForm;