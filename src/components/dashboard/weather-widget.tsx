'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Cloud, Sun, CloudRain, Wind, Droplets } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface WeatherData {
  temperature: number
  condition: string
  humidity: number
  windSpeed: number
  icon: string
}

export function WeatherWidget() {
  const [weather, setWeather] = useState<WeatherData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchWeather = async () => {
      try {
        // Using Open-Meteo API (free, no API key required)
        // Accra, Ghana coordinates
        const res = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=5.6037&longitude=-0.1870&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=Africa%2FAccra'
        )

        if (res.ok) {
          const data = await res.json()
          const current = data.current

          // Map weather code to condition
          const getCondition = (code: number) => {
            if (code === 0) return 'Clear'
            if (code <= 3) return 'Partly Cloudy'
            if (code <= 48) return 'Foggy'
            if (code <= 67) return 'Rain'
            if (code <= 77) return 'Snow'
            if (code <= 82) return 'Showers'
            if (code <= 86) return 'Snow Showers'
            return 'Thunderstorm'
          }

          const getIcon = (code: number) => {
            if (code === 0) return 'sun'
            if (code <= 3) return 'partly-cloudy'
            if (code <= 48) return 'fog'
            if (code <= 67) return 'rain'
            if (code <= 77) return 'snow'
            if (code <= 82) return 'showers'
            return 'thunderstorm'
          }

          setWeather({
            temperature: Math.round(current.temperature_2m),
            condition: getCondition(current.weather_code),
            humidity: current.relative_humidity_2m,
            windSpeed: Math.round(current.wind_speed_10m),
            icon: getIcon(current.weather_code),
          })
        }
      } catch (error) {
        console.error('Error fetching weather:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchWeather()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-12 w-12 rounded-xl" />
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!weather) return null

  const getWeatherIcon = () => {
    switch (weather.icon) {
      case 'sun':
        return <Sun className="h-6 w-6 text-amber-500" />
      case 'partly-cloudy':
        return <Cloud className="h-6 w-6 text-slate-400" />
      case 'fog':
        return <Cloud className="h-6 w-6 text-slate-400" />
      case 'rain':
      case 'showers':
        return <CloudRain className="h-6 w-6 text-blue-500" />
      case 'snow':
      case 'snow-showers':
        return <Cloud className="h-6 w-6 text-blue-300" />
      case 'thunderstorm':
        return <CloudRain className="h-6 w-6 text-purple-500" />
      default:
        return <Cloud className="h-6 w-6 text-slate-400" />
    }
  }

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
              Accra Weather
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">{weather.temperature}°C</span>
              <span className="text-sm text-slate-600 dark:text-slate-400">{weather.condition}</span>
            </div>
            <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1">
                <Droplets className="h-3 w-3" />
                <span>{weather.humidity}%</span>
              </div>
              <div className="flex items-center gap-1">
                <Wind className="h-3 w-3" />
                <span>{weather.windSpeed} km/h</span>
              </div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800">
            {getWeatherIcon()}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
