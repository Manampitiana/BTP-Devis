import { LoaderCircle, ShieldCheck } from 'lucide-react'

export default function AuthLoading() {
  return (
   <div className="fixed inset-0 z-50 bg-beton flex items-center justify-center px-4">
      <div className="w-full max-w-sm">

        <div className="flex flex-col items-center text-center">

          {/* Icon */}
          <div className="relative mb-6">
            <div className="h-20 w-20 rounded-2xl bg-chantier/10 flex items-center justify-center">
              <ShieldCheck className="h-9 w-9 text-chantier" />
            </div>

            <div className="absolute -bottom-4 right-6  h-8 w-8 rounded-full bg-beton border border-white/10 flex items-center justify-center">
              <LoaderCircle className="h-5 w-5 text-chantier animate-spin" />
            </div>
          </div>

          {/* Text */}
          <h2 className="text-base font-semibold text-encre">
            Vérification de votre session
          </h2>

          <p className="mt-2 text-sm text-doux">
            Nous préparons votre espace de travail...
          </p>

          {/* Progress animation */}
          <div className="mt-7 h-1 w-48 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/2 rounded-full bg-chantier animate-[loading_1.5s_ease-in-out_infinite]" />
          </div>

          <p className="mt-4 text-xs text-doux/70">
            Veuillez patienter
          </p>

        </div>
      </div>
    </div>
  )
}