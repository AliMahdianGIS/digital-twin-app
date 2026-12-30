import { isRouteErrorResponse, Link, useRouteError } from 'react-router'

const ErrorPage = () => {
  const error = useRouteError()

  return (
    <main className="p-5 font-sans">
      <h1 className="text-3xl font-bold">Oops</h1>
      <p className="my-3">
        {isRouteErrorResponse(error)
          ? 'This page does not exist.'
          : 'An unexpected error occurred.'}
      </p>
      <Link to="/" className="underline">
        Back to the map
      </Link>
    </main>
  )
}

export default ErrorPage
