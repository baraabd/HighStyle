import { useAppSelector } from "@/Redux/Hooks";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useState } from "react";
import { Eye, EyeOff } from "react-feather";
import { toast } from "react-toastify";
import { LOGIN_USER } from "@/GraphQL/Mutations/authMutations";
import { useApolloClient, useMutation } from "@apollo/client/react";
import { loginSchema, validationErrors } from "../../../utils/validation";

const LoginForm = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const [login, { loading }] = useMutation<{ login: { user: { id: string } } }>(LOGIN_USER);
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  interface Errors {
    email?: string;
    password?: string;
  }

  const [errors, setErrors] = useState<Errors>({});
  const [formValues, setFormValues] = useState({
    email: "",
    password: "",
  });

  const { email, password } = formValues;
  const router = useRouter();
  const client = useApolloClient();

  const handleUserValue = (event: ChangeEvent<HTMLInputElement>) => {
    setFormValues({ ...formValues, [event.target.name]: event.target.value });
  };

  const formSubmitHandle = async (event: FormEvent) => {
    event.preventDefault();
    setErrors({}); // Reset previous errors

    try {
      await loginSchema.validate(formValues, { abortEarly: false });

      const { data } = await login({
        variables: {
          email,
          password,
          rememberMe,
        },
      });

      if (!data?.login.user.id) throw new Error("Missing staff identity");
      await client.clearStore();
      toast.success("Login successful");
      router.replace("/" + i18LangStatus + "/dashboard");
    } catch (error) {
      const fields = validationErrors(error);
      if (fields) setErrors(fields);
      else toast.error(error instanceof Error ? error.message : "An error occurred during login");
    }
  };

  return (
    <form
      className="form-horizontal auth-form"
      autoComplete="on"
      onSubmit={formSubmitHandle}
    >
      <div className="mb-3">
        <label className="form-label" htmlFor="exampleInputEmail1">Email</label>
        <input
          className="form-control"
          required
          onChange={handleUserValue}
          type="email"
          name="email"
          value={email}
          placeholder="Email"
          id="exampleInputEmail1"
          autoComplete="username"
        />
        {errors.email && <div className="errorMsg">{errors.email}</div>}
      </div>

      <div className="mb-3">
        <label className="form-label" htmlFor="exampleInputPassword1">Password</label>
        <div className="input-group">
          <input
            className="form-control"
            required
            onChange={handleUserValue}
            type={showPassword ? "text" : "password"}
            name="password"
            value={password}
            placeholder="Password"
            id="exampleInputPassword1"
            autoComplete="current-password"
          />
          <button type="button" className="input-group-text md-auth-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? <Eye /> : <EyeOff />}
          </button>
        </div>
        {errors.password && <div className="errorMsg">{errors.password}</div>}
      </div>

      <div className="form-terms">
        <div className="custom-control custom-checkbox me-sm-2">
          <label className="form-label d-block">
            <input
              className="form-check-input checkbox_animated"
              id="chk-ani2"
              type="checkbox"
              onChange={() => setRememberMe(!rememberMe)}
            />
            Remember Me

          </label>
        </div>
      </div>

      <div className="form-button">
        <button className="btn btn-primary" type="submit" disabled={loading}>
          {loading ? <div className="loader"></div> : "Login"}
        </button>
      </div>

    </form>
  );
};

export default LoginForm;

